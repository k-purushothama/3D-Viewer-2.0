import * as THREE from 'three';
import { TrackballControls } from 'three/examples/jsm/controls/TrackballControls.js';
import type { CameraMode, NamedView } from './types';

const DEFAULT_PERSPECTIVE_FOV = 35;
const NEAR_PERSPECTIVE = 0.1;
const FAR_PERSPECTIVE = 5000;
const NEAR_ORTHO = -5000;
const FAR_ORTHO = 5000;

const DIRECTIONS: Record<NamedView, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0, 1),
  back: new THREE.Vector3(0, 0, -1),
  right: new THREE.Vector3(1, 0, 0),
  left: new THREE.Vector3(-1, 0, 0),
  top: new THREE.Vector3(0, 1, 0),
  bottom: new THREE.Vector3(0, -1, 0),
  iso: new THREE.Vector3(1, 0.8, 1).normalize(),
};

/**
 * Owns both a PerspectiveCamera and an OrthographicCamera plus a single set of
 * TrackballControls. The active camera is what gets rendered. Switching modes
 * preserves the current target and frames the same scene.
 */
export class CameraController {
  perspective: THREE.PerspectiveCamera;
  orthographic: THREE.OrthographicCamera;
  controls: TrackballControls;

  private mode: CameraMode;
  private aspect = 1;
  private orthoHalfHeight = 100;

  /** Reset state, captured at fitToBox time so reset() works without args. */
  private resetState: {
    mode: CameraMode;
    position: THREE.Vector3;
    target: THREE.Vector3;
    up: THREE.Vector3;
    orthoZoom: number;
  } | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private onChange: () => void,
    initialMode: CameraMode = 'orthographic',
  ) {
    this.perspective = new THREE.PerspectiveCamera(
      DEFAULT_PERSPECTIVE_FOV,
      1,
      NEAR_PERSPECTIVE,
      FAR_PERSPECTIVE,
    );
    this.perspective.position.set(0, 0, 300);
    this.perspective.up.set(0, 1, 0);

    this.orthographic = new THREE.OrthographicCamera(
      -100,
      100,
      100,
      -100,
      NEAR_ORTHO,
      FAR_ORTHO,
    );
    this.orthographic.position.set(0, 0, 300);
    this.orthographic.up.set(0, 1, 0);

    this.mode = initialMode;
    this.controls = new TrackballControls(this.activeCamera, canvas);
    this.applyControlConfig();
    this.controls.addEventListener('change', this.onChange);
  }

  get activeCamera(): THREE.Camera {
    return this.mode === 'perspective' ? this.perspective : this.orthographic;
  }

  getMode(): CameraMode {
    return this.mode;
  }

  /** Half-height of the orthographic frustum (read-only). Used by
   *  serialization to capture the user's zoom level for round-trip. */
  getOrthoHalfHeight(): number {
    return this.orthoHalfHeight;
  }

  /** Setter counterpart to {@link getOrthoHalfHeight} — applies the new
   *  half-height and refreshes the frustum. */
  setOrthoHalfHeight(value: number): void {
    this.orthoHalfHeight = Math.max(value, 0.5);
    this.updateOrthoFrustum();
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    const target = this.controls.target.clone();
    const prevCam = this.activeCamera;
    const distance = prevCam.position.distanceTo(target);
    const direction = new THREE.Vector3()
      .subVectors(prevCam.position, target)
      .normalize();
    const up = prevCam.up.clone();

    this.mode = mode;
    const next = this.activeCamera;
    next.position.copy(target).addScaledVector(direction, distance);
    next.up.copy(up);
    next.lookAt(target);

    if (mode === 'orthographic') {
      this.orthoHalfHeight = Math.max(distance * 0.55, 10);
      this.updateOrthoFrustum();
    }

    // Recreate TrackballControls bound to the new active camera.
    this.controls.removeEventListener('change', this.onChange);
    this.controls.dispose();
    this.controls = new TrackballControls(next, this.canvas);
    this.applyControlConfig();
    this.controls.target.copy(target);
    this.controls.addEventListener('change', this.onChange);
    this.onChange();
  }

  update(): void {
    this.controls.update();
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(height, 1);
    this.perspective.aspect = this.aspect;
    this.perspective.updateProjectionMatrix();
    this.updateOrthoFrustum();
    this.controls.handleResize();
    this.onChange();
  }

  private updateOrthoFrustum(): void {
    const h = this.orthoHalfHeight;
    const w = h * this.aspect;
    this.orthographic.left = -w;
    this.orthographic.right = w;
    this.orthographic.top = h;
    this.orthographic.bottom = -h;
    this.orthographic.updateProjectionMatrix();
  }

  fitToObject(object: THREE.Object3D, padding = 1.25): void {
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) return;
    this.fitToBox(box, padding);
  }

  fitToBox(box: THREE.Box3, padding = 1.25): void {
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const center = sphere.center;
    const radius = Math.max(sphere.radius, 1e-3);

    // Direction from current camera to target — preserve the user's view angle.
    const cam = this.activeCamera;
    let dir = new THREE.Vector3().subVectors(cam.position, this.controls.target);
    if (dir.lengthSq() < 1e-6) dir = DIRECTIONS.front.clone();
    dir.normalize();

    const fovRad = THREE.MathUtils.degToRad(this.perspective.fov);
    const distance = (radius * padding) / Math.sin(fovRad / 2);

    cam.position.copy(center).addScaledVector(dir, distance);
    this.controls.target.copy(center);
    cam.up.set(0, 1, 0);
    cam.lookAt(center);

    this.orthoHalfHeight = radius * padding;
    this.updateOrthoFrustum();

    // Capture reset state.
    this.resetState = {
      mode: this.mode,
      position: cam.position.clone(),
      target: center.clone(),
      up: cam.up.clone(),
      orthoZoom: this.orthoHalfHeight,
    };

    this.clearTrackballMomentum();
    this.controls.update();
    this.onChange();
  }

  /**
   * TrackballControls keeps `_movePrev` / `_moveCurr` (rotation), `_zoomStart`
   * / `_zoomEnd`, `_panStart` / `_panEnd` from the last user input. With
   * `dynamicDampingFactor > 0` those interpolate toward each other across
   * frames — when we externally jump the camera (e.g. setView), residual
   * difference between the start/end pairs gets re-applied on top of the
   * jump and shows up as a small drift / wobble. Snap them to equal so the
   * next update() applies zero delta.
   */
  private clearTrackballMomentum(): void {
    const c = this.controls as unknown as Record<string, unknown>;
    const snap = (aKey: string, bKey: string) => {
      const a = c[aKey] as THREE.Vector2 | undefined;
      const b = c[bKey] as THREE.Vector2 | undefined;
      if (a && b && typeof (a as THREE.Vector2).copy === 'function') {
        (b as THREE.Vector2).copy(a as THREE.Vector2);
      }
    };
    snap('_movePrev', '_moveCurr');
    snap('_zoomStart', '_zoomEnd');
    snap('_panStart', '_panEnd');
  }

  /**
   * Snap to a named anatomical view. Frames the given box (or current scene if
   * omitted) from the chosen direction. Used for "anterior" (front) on first load.
   */
  setView(view: NamedView, box?: THREE.Box3, padding = 1.25): void {
    const dir = DIRECTIONS[view].clone();
    // Surgical data convention: +Z = patient SUPERIOR. To keep the patient
    // standing upright on screen for lateral / front / back views, the
    // camera's up vector should align with +Z. The only exception is when
    // the view direction itself is along ±Z (superior/inferior axial-style
    // views) — there +Z is parallel to the view, so we fall back to
    // anatomical "anterior up" (= -Y) which matches radiology conventions.
    const upForView = (d: THREE.Vector3): THREE.Vector3 =>
      Math.abs(d.z) > 0.9 ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, 1);

    if (!box || box.isEmpty()) {
      // Just rotate around current target without changing distance.
      const cam = this.activeCamera;
      const distance = cam.position.distanceTo(this.controls.target);
      cam.position
        .copy(this.controls.target)
        .addScaledVector(dir, distance);
      cam.up.copy(upForView(dir));
      cam.lookAt(this.controls.target);
      this.clearTrackballMomentum();
      this.controls.update();
      this.onChange();
      return;
    }

    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const center = sphere.center;
    const radius = Math.max(sphere.radius, 1e-3);
    const fovRad = THREE.MathUtils.degToRad(this.perspective.fov);
    const distance = (radius * padding) / Math.sin(fovRad / 2);

    const cam = this.activeCamera;
    cam.position.copy(center).addScaledVector(dir, distance);
    this.controls.target.copy(center);
    cam.up.copy(upForView(dir));
    cam.lookAt(center);

    this.orthoHalfHeight = radius * padding;
    this.updateOrthoFrustum();

    this.resetState = {
      mode: this.mode,
      position: cam.position.clone(),
      target: center.clone(),
      up: cam.up.clone(),
      orthoZoom: this.orthoHalfHeight,
    };

    this.clearTrackballMomentum();
    this.controls.update();
    this.onChange();
  }

  reset(): void {
    if (!this.resetState) {
      this.controls.reset();
      this.onChange();
      return;
    }
    if (this.resetState.mode !== this.mode) this.setMode(this.resetState.mode);
    const cam = this.activeCamera;
    cam.position.copy(this.resetState.position);
    this.controls.target.copy(this.resetState.target);
    cam.up.copy(this.resetState.up);
    cam.lookAt(this.resetState.target);
    this.orthoHalfHeight = this.resetState.orthoZoom;
    this.updateOrthoFrustum();
    this.controls.update();
    this.onChange();
  }

  /** Programmatic dolly used by zoom in/out toolbar buttons. */
  dolly(factor: number): void {
    const cam = this.activeCamera;
    const target = this.controls.target;
    const offset = new THREE.Vector3().subVectors(cam.position, target);
    const newDistance = Math.max(offset.length() / factor, 0.5);
    offset.setLength(newDistance);
    cam.position.copy(target).add(offset);
    this.orthoHalfHeight = Math.max(this.orthoHalfHeight / factor, 0.5);
    this.updateOrthoFrustum();
    this.controls.update();
    this.onChange();
  }

  private applyControlConfig(): void {
    this.controls.rotateSpeed = 2.5;
    this.controls.zoomSpeed = 1.4;
    this.controls.panSpeed = 0.8;
    this.controls.noZoom = false;
    this.controls.noPan = false;
    this.controls.staticMoving = false;
    this.controls.dynamicDampingFactor = 0.2;
  }

  dispose(): void {
    this.controls.removeEventListener('change', this.onChange);
    this.controls.dispose();
  }
}
