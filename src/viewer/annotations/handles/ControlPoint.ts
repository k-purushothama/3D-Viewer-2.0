import * as THREE from 'three';
import type { DisposalRegistry } from '../../core/DisposalRegistry';
import { screenConstantScale } from './scaleForCamera';

const SHARED_GEOMETRY: THREE.SphereGeometry = new THREE.SphereGeometry(1, 16, 12);

/** Theme-aligned handle colors (kept here so we don't pull CSS at runtime). */
const COLOR_DEFAULT = 0xc4c9d2;
const COLOR_HOVER = 0xf37021;
const COLOR_SELECTED = 0xf37021;
const COLOR_FLASH = 0x9aabbf;

/** Pixel radius the handle should occupy on screen — screen-constant. */
const HANDLE_PIXEL_RADIUS = 2.5;

export interface ControlPointInit {
  annotationId: string;
  pointIndex: number;
  position: THREE.Vector3;
  normal: THREE.Vector3 | null;
  sceneObjectId: string | null;
  /**
   * When true, the handle drags on the camera-facing plane and never snaps
   * to mesh surfaces. Used by Note bubble anchors that float in space.
   */
  freeFloating?: boolean;
}

/**
 * Draggable sphere handle. Uses a shared geometry across instances; per-handle
 * MeshBasicMaterial (no PBR — handles should look identical regardless of
 * lighting). Always-on-top rendering via depthTest=false + high renderOrder.
 *
 * Size is a screen-space constant — SceneManager.tick calls .tick() on every
 * control point each frame.
 */
export class ControlPoint extends THREE.Mesh<
  THREE.SphereGeometry,
  THREE.MeshBasicMaterial
> {
  override readonly userData: {
    kind: 'controlPoint';
    annotationId: string;
    pointIndex: number;
  } & Record<string, unknown>;

  surfaceNormal: THREE.Vector3 | null;
  sceneObjectId: string | null;
  /** When true, drag controller skips surface raycast for this handle. */
  freeFloating: boolean;

  private state: 'default' | 'hover' | 'selected' = 'default';
  private flashUntil: number = 0;

  constructor(init: ControlPointInit, disposal: DisposalRegistry) {
    const material = disposal.track(
      new THREE.MeshBasicMaterial({
        color: COLOR_DEFAULT,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    super(SHARED_GEOMETRY, material);
    this.userData = {
      kind: 'controlPoint',
      annotationId: init.annotationId,
      pointIndex: init.pointIndex,
    };
    this.position.copy(init.position);
    this.surfaceNormal = init.normal ? init.normal.clone() : null;
    this.sceneObjectId = init.sceneObjectId;
    this.freeFloating = init.freeFloating ?? false;
    this.renderOrder = 1000;
    this.frustumCulled = false;
    this.matrixAutoUpdate = true;
  }

  setPosition(pos: THREE.Vector3, normal: THREE.Vector3 | null): void {
    this.position.copy(pos);
    this.surfaceNormal = normal ? normal.clone() : null;
  }

  setHover(hover: boolean): void {
    if (hover && this.state !== 'selected') {
      this.material.color.setHex(COLOR_HOVER);
      this.state = 'hover';
    } else if (!hover && this.state === 'hover') {
      this.material.color.setHex(COLOR_DEFAULT);
      this.state = 'default';
    }
  }

  setSelected(selected: boolean): void {
    if (selected) {
      this.material.color.setHex(COLOR_SELECTED);
      this.material.opacity = 1.0;
      this.state = 'selected';
    } else {
      this.material.color.setHex(COLOR_DEFAULT);
      this.material.opacity = 0.95;
      this.state = 'default';
    }
  }

  /** Brief 300ms color flash to confirm a snap. */
  flash(): void {
    this.flashUntil = performance.now() + 300;
    this.material.color.setHex(COLOR_FLASH);
  }

  /**
   * Update screen-constant scale. Called every frame from SceneManager.
   * Returns true if the handle changed (e.g. flash ended) and a re-render is
   * needed.
   */
  tick(
    camera: THREE.Camera,
    viewportHeight: number,
    fallbackOrthoHeight: number,
  ): boolean {
    let needsRender = false;
    if (this.flashUntil > 0 && performance.now() > this.flashUntil) {
      this.flashUntil = 0;
      this.setSelected(this.state === 'selected');
      needsRender = true;
    }
    const scale = screenConstantScale(
      camera,
      this.position,
      viewportHeight,
      fallbackOrthoHeight,
      HANDLE_PIXEL_RADIUS,
    );
    this.scale.setScalar(scale);
    return needsRender;
  }
}
