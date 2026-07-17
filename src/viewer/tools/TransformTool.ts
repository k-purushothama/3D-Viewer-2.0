import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { Tool, ToolContext, ToolId } from './Tool';
import type { Command } from '../history/UndoStack';
import type { SceneObject } from '../scene/SceneObject';
import type { Plane } from '../geometry/Plane';

/**
 * Two modes — Scale was removed per surgical-planning UX feedback (resizing
 * imported anatomy is rarely intentional and was a footgun).
 */
export type TransformMode = 'translate' | 'rotate';
export type TransformSpace = 'world' | 'local';

export interface TransformToolEvents {
  modeChange: { mode: TransformMode };
  spaceChange: { space: TransformSpace };
  readout: { mode: TransformMode; values: [number, number, number] | null };
  attached: { id: string | null };
  pivotChange: { hasCustomPivot: boolean };
}

const SNAP_TRANSLATE = 1; // mm
const SNAP_ROTATE = THREE.MathUtils.degToRad(5);

/**
 * Wraps three.js TransformControls. The gizmo attaches to whatever
 * SceneObject is currently selected via SceneObjectSelection. Modes T/R/S
 * are toggled via keyboard or the in-viewport switch.
 *
 * Coexistence:
 *   - TransformControls captures pointers when the user grabs a gizmo handle.
 *     ToolManager's pendingClick is cleared during gizmo drag via the
 *     'dragging-changed' event so we don't accidentally treat the release as
 *     a click.
 *   - HandleDragController never targets gizmo meshes (they live outside the
 *     annotation layer).
 */
export class TransformTool implements Tool {
  readonly id: ToolId = 'transform';

  private ctx!: ToolContext;
  private controls: TransformControls | null = null;
  private offSelectionChange: (() => void) | null = null;
  private offPlaneSelection: (() => void) | null = null;

  /** Snapshot of mesh.matrix at drag start, for undo + Esc cancel. */
  private startMatrix: THREE.Matrix4 | null = null;
  private startTRS: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 } | null = null;
  private attachedObject: SceneObject | null = null;
  /** When non-null, the gizmo is editing a plane via its visual.group. */
  private attachedPlane: Plane | null = null;
  private startPlaneSnapshot: {
    point: THREE.Vector3;
    normal: THREE.Vector3;
  } | null = null;
  private releaseContinuousRender: (() => void) | null = null;

  /** Public so the React layer can read mode + readouts. */
  private mode: TransformMode = 'translate';

  /** World-space coordinate system used by the gizmo handles. */
  private space: TransformSpace = 'world';
  /** When non-null, the gizmo orbits this world-space pivot instead of the
   *  mesh's local origin. */
  private customPivot: THREE.Vector3 | null = null;
  /** Wrapper Object3D that the mesh is temporarily reparented to so the
   *  gizmo can rotate/translate around the custom pivot. Recreated on each
   *  attach; baked back to worldRoot on drag end. */
  private pivotAnchor: THREE.Group | null = null;
  /** True while the next viewport click should set the pivot. */
  private pivotPickMode = false;

  /** Listeners for the React layer. */
  private listeners = new Set<(e: TransformToolEvents['readout']) => void>();
  private modeListeners = new Set<(mode: TransformMode) => void>();
  private spaceListeners = new Set<(space: TransformSpace) => void>();
  private attachListeners = new Set<(id: string | null) => void>();
  private pivotListeners = new Set<(hasPivot: boolean) => void>();

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
    const camera = ctx.manager.camera.activeCamera;
    const dom = ctx.manager.renderer.domElement;
    this.controls = new TransformControls(camera, dom);
    this.controls.setMode(this.mode);
    this.controls.setSize(0.9);
    this.controls.setSpace(this.space);

    this.controls.addEventListener('change', () => {
      ctx.manager.requestRender();
      this.emitReadout();
    });
    this.controls.addEventListener('dragging-changed', (event) => {
      const dragging = (event as unknown as { value: boolean }).value;
      // TransformControls and TrackballControls both listen to canvas pointer
      // events. Without this, dragging a gizmo handle ALSO rotates the camera.
      // Disable nav controls for the duration of the gizmo drag.
      ctx.manager.camera.controls.enabled = !dragging;
      if (dragging) {
        // Hold continuous rendering so the mesh visually tracks the cursor
        // 1:1 instead of waiting for the next requestRender check.
        this.releaseContinuousRender?.();
        this.releaseContinuousRender = ctx.manager.beginContinuousRender();
        this.onDragStart();
      } else {
        this.releaseContinuousRender?.();
        this.releaseContinuousRender = null;
        this.onDragEnd();
      }
    });

    // Re-bind the camera if the engine swaps modes (perspective ↔ ortho).
    const cameraModeOff = ctx.manager.bus.on('cameraModeChange', () => {
      if (this.controls) {
        this.controls.camera = ctx.manager.camera.activeCamera;
      }
    });
    this.cleanupExtras.push(cameraModeOff);

    // Add the gizmo helper to the scene. In three 0.160 TransformControls
    // extends Object3D, so it can be added directly.
    ctx.manager.scene.add(this.controls as unknown as THREE.Object3D);

    // Attach to the currently-selected SceneObject OR plane.
    this.refreshAttachment();
    this.offSelectionChange = ctx.selection.bus.on('changed', () =>
      this.refreshAttachment(),
    );
    this.offPlaneSelection = ctx.planes.bus.on('selected', () =>
      this.refreshAttachment(),
    );

    ctx.manager.requestRender();
  }

  /** Pick whichever selection (object OR plane) to attach the gizmo to. */
  private refreshAttachment(): void {
    // Bake/free any prior pivot anchor BEFORE re-attaching to a new target.
    // Centralised here so every transition — object→object, object→plane and
    // object→nothing — frees the anchor consistently. Previously only the
    // object→object path tore it down; selecting a plane or clicking empty
    // space orphaned the anchor with the mesh still inside it, and the next
    // teardown then removed mesh+anchor together — making the
    // previously-selected object disappear from the scene.
    this.tearDownPivotAnchor();
    const objId = this.ctx.selection.getId();
    if (objId) {
      this.attachToObject(objId);
      return;
    }
    const planeId = this.ctx.planes.getSelectedId();
    if (planeId) {
      this.attachToPlane(planeId);
      return;
    }
    this.attachNothing();
  }

  deactivate(): void {
    if (!this.controls) return;
    this.offSelectionChange?.();
    this.offSelectionChange = null;
    this.offPlaneSelection?.();
    this.offPlaneSelection = null;
    for (const off of this.cleanupExtras) off();
    this.cleanupExtras.length = 0;
    this.releaseContinuousRender?.();
    this.releaseContinuousRender = null;
    // Always re-enable nav controls — they may have been disabled mid-drag.
    this.ctx.manager.camera.controls.enabled = true;
    this.tearDownPivotAnchor();
    try {
      this.controls.detach();
    } catch {
      /* noop */
    }
    this.ctx.manager.scene.remove(this.controls as unknown as THREE.Object3D);
    this.controls.dispose();
    this.controls = null;
    this.attachedObject = null;
    this.attachedPlane = null;
    this.startPlaneSnapshot = null;
    this.startMatrix = null;
    this.startTRS = null;
    this.pivotPickMode = false;
    this.notifyAttached(null);
    this.notifyReadout(null);
    this.ctx.manager.requestRender();
  }

  setMode(mode: TransformMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.controls?.setMode(mode);
    this.notifyMode(mode);
    this.emitReadout();
    this.ctx.manager.requestRender();
  }

  getMode(): TransformMode {
    return this.mode;
  }

  setSpace(space: TransformSpace): void {
    if (space === this.space) return;
    this.space = space;
    this.controls?.setSpace(space);
    this.notifySpace(space);
    this.ctx.manager.requestRender();
  }

  getSpace(): TransformSpace {
    return this.space;
  }

  /** True if a custom pivot is currently active. */
  hasCustomPivot(): boolean {
    return this.customPivot !== null;
  }

  /**
   * Enter "pick pivot" mode — the next viewport click on the selected mesh
   * will become the gizmo pivot. Cancelled by Esc or a re-call with false.
   */
  setPivotPickMode(enabled: boolean): void {
    if (this.pivotPickMode === enabled) return;
    this.pivotPickMode = enabled;
    this.ctx.manager.requestRender();
  }

  isPivotPickMode(): boolean {
    return this.pivotPickMode;
  }

  /**
   * Programmatically set the pivot to a world-space point (or `null` to
   * reset back to the mesh origin). Reattaches the gizmo so the pivot
   * change takes effect immediately.
   */
  setPivot(point: THREE.Vector3 | null): void {
    this.customPivot = point ? point.clone() : null;
    this.pivotPickMode = false;
    this.refreshAttachment();
    this.notifyPivot();
  }

  setSnapping(enabled: boolean): void {
    if (!this.controls) return;
    if (enabled) {
      this.controls.translationSnap = SNAP_TRANSLATE;
      this.controls.rotationSnap = SNAP_ROTATE;
    } else {
      this.controls.translationSnap = null;
      this.controls.rotationSnap = null;
    }
  }

  /** Subscribe to live numeric readouts during drag. */
  onReadout(fn: (e: TransformToolEvents['readout']) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onModeChange(fn: (mode: TransformMode) => void): () => void {
    this.modeListeners.add(fn);
    return () => this.modeListeners.delete(fn);
  }

  onSpaceChange(fn: (space: TransformSpace) => void): () => void {
    this.spaceListeners.add(fn);
    return () => this.spaceListeners.delete(fn);
  }

  onAttachedChange(fn: (id: string | null) => void): () => void {
    this.attachListeners.add(fn);
    return () => this.attachListeners.delete(fn);
  }

  onPivotChange(fn: (hasPivot: boolean) => void): () => void {
    this.pivotListeners.add(fn);
    return () => this.pivotListeners.delete(fn);
  }

  // ---- Tool interface ----
  onPointerMove(_e: PointerEvent): boolean {
    return false;
  }

  /**
   * In pivot-pick mode, intercept clicks to capture a surface point as the
   * new gizmo pivot. Returns true to consume the click so it doesn't fall
   * through to selection / annotation logic.
   */
  onClick(_e: PointerEvent): boolean {
    if (!this.pivotPickMode || !this.attachedObject) return false;
    // Use the existing ToolContext raycaster. The cursor's NDC is already
    // up to date at this point thanks to ToolManager's updatePointerNDC.
    const hits = this.ctx.raycaster.intersectObject(
      this.attachedObject.mesh,
      true,
    );
    const hit = hits.find((h) => (h.object as THREE.Mesh).isMesh && h.point);
    if (!hit) return false;
    this.setPivot(hit.point.clone());
    return true;
  }
  onPointerUp(_e: PointerEvent): boolean {
    return false;
  }
  onDoubleClick(_e: PointerEvent): boolean {
    return false;
  }
  onKeyDown(e: KeyboardEvent): boolean {
    if (!this.controls) return false;
    if (e.key === 't' || e.key === 'T') {
      this.setMode('translate');
      return true;
    }
    if (e.key === 'r' || e.key === 'R') {
      this.setMode('rotate');
      return true;
    }
    if (e.key === 'Shift') {
      this.setSnapping(true);
      return false; // don't consume — Shift is also used elsewhere
    }
    if (e.key === 'Escape') {
      // Mid-drag cancel: revert to start.
      if (this.controls.dragging && this.startMatrix && this.attachedObject) {
        this.attachedObject.mesh.matrix.copy(this.startMatrix);
        this.attachedObject.mesh.matrix.decompose(
          this.attachedObject.mesh.position,
          this.attachedObject.mesh.quaternion,
          this.attachedObject.mesh.scale,
        );
        this.attachedObject.mesh.matrixAutoUpdate = false;
        this.attachedObject.mesh.updateMatrix();
        this.startMatrix = null;
        this.startTRS = null;
        this.ctx.manager.requestRender();
        return true;
      }
    }
    return false;
  }

  // ---- Internal ----
  private cleanupExtras: Array<() => void> = [];

  private attachToObject(id: string): void {
    if (!this.controls) return;
    const obj = this.ctx.sceneObjects.get(id);
    if (!obj) {
      this.attachNothing();
      return;
    }
    // Any prior pivot anchor has already been baked back to worldRoot by
    // refreshAttachment() before we get here, so pivotAnchor is null now.

    obj.mesh.matrixAutoUpdate = true;
    // Build an anchor Group at the gizmo pivot and reparent the mesh into
    // it (Object3D.attach preserves world transform). Default pivot is the
    // mesh's world-space bounding-box centre so the gizmo lands ON the
    // selected object rather than at the mesh's local origin — which for
    // loaded surgical data often coincides with the file origin and sits
    // far from the visible geometry. Dragging the anchor then rotates /
    // translates the mesh AROUND this pivot.
    const pivot = this.customPivot ?? this.computeDefaultPivot(obj.mesh);
    const anchor = new THREE.Group();
    anchor.name = 'TransformPivotAnchor';
    anchor.userData.toolRaycast = 'skip';
    anchor.position.copy(pivot);
    anchor.matrixAutoUpdate = true;
    this.ctx.stages.worldRoot.add(anchor);
    anchor.attach(obj.mesh);
    this.pivotAnchor = anchor;
    this.controls.attach(anchor);

    this.attachedObject = obj;
    this.attachedPlane = null;
    this.notifyAttached(id);
    this.ctx.manager.requestRender();
  }

  /** World-space centre of the mesh's bounding box; used as the default gizmo
   *  pivot when the user hasn't picked one explicitly. */
  private computeDefaultPivot(mesh: THREE.Mesh): THREE.Vector3 {
    const box = new THREE.Box3().setFromObject(mesh, true);
    if (box.isEmpty()) return mesh.getWorldPosition(new THREE.Vector3());
    return box.getCenter(new THREE.Vector3());
  }

  /**
   * Bake any in-flight pivot anchor: reparent the mesh (and anything else the
   * anchor holds) back to the worldRoot preserving world transform, then
   * dispose the anchor.
   *
   * IMPORTANT: this must NOT depend on `attachedObject`. attachNothing() and
   * attachToPlane() clear attachedObject before re-attaching, so trusting it
   * here would leave the previously-selected mesh orphaned inside the removed
   * anchor — and the object would vanish from the scene. We instead reparent
   * whatever children the anchor actually contains (Object3D.attach preserves
   * the world transform).
   */
  private tearDownPivotAnchor(): void {
    if (!this.pivotAnchor) return;
    const anchor = this.pivotAnchor;
    this.pivotAnchor = null;
    for (const child of [...anchor.children]) {
      this.ctx.stages.worldRoot.attach(child);
      child.matrixAutoUpdate = false;
      child.updateMatrix();
    }
    anchor.removeFromParent();
  }

  private attachToPlane(id: string): void {
    if (!this.controls) return;
    const plane = this.ctx.planes.get(id);
    if (!plane) {
      this.attachNothing();
      return;
    }
    // Seed the gizmo helper at the plane's point/normal. PlaneVisual already
    // tracks position+orientation internally — we mirror it onto a temporary
    // anchor object that the gizmo controls.
    const anchor = plane.visual.group;
    anchor.matrixAutoUpdate = true;
    this.controls.attach(anchor);
    this.attachedObject = null;
    this.attachedPlane = plane;
    // Scale mode is gone; nothing to coerce here anymore.
    this.notifyAttached(id);
    this.ctx.manager.requestRender();
  }

  private attachNothing(): void {
    this.controls?.detach();
    this.attachedObject = null;
    this.attachedPlane = null;
    this.notifyAttached(null);
    this.ctx.manager.requestRender();
  }

  private onDragStart(): void {
    if (this.attachedObject) {
      const m = this.attachedObject.mesh;
      // When a pivot anchor is active, the mesh's local matrix is relative
      // to the anchor — to snapshot the world-pose for undo, we need to
      // sample the world matrix instead.
      if (this.pivotAnchor && m.parent === this.pivotAnchor) {
        m.updateMatrixWorld(true);
        this.startMatrix = m.matrixWorld.clone();
      } else {
        this.startMatrix = m.matrix.clone();
      }
      this.startTRS = {
        pos: m.position.clone(),
        quat: m.quaternion.clone(),
        scale: m.scale.clone(),
      };
      return;
    }
    if (this.attachedPlane) {
      const visual = this.attachedPlane.visual.group;
      this.startMatrix = visual.matrix.clone();
      this.startTRS = {
        pos: visual.position.clone(),
        quat: visual.quaternion.clone(),
        scale: visual.scale.clone(),
      };
      this.startPlaneSnapshot = {
        point: this.attachedPlane.point.clone(),
        normal: this.attachedPlane.normal.clone(),
      };
    }
  }

  private onDragEnd(): void {
    // ---- Plane drag end: write back to plane state ----
    if (this.attachedPlane && this.startPlaneSnapshot) {
      const plane = this.attachedPlane;
      const visual = plane.visual.group;
      // Plane normal lives along the visual's local +Z (PlaneVisual builds
      // the quad in local space then orients via lookAt). After a rotate
      // gizmo drag, we extract +Z in world space.
      const newPoint = new THREE.Vector3().copy(visual.position);
      const newNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(
        visual.quaternion,
      );
      const before = {
        point: this.startPlaneSnapshot.point.clone(),
        normal: this.startPlaneSnapshot.normal.clone(),
      };
      this.startPlaneSnapshot = null;
      this.startMatrix = null;
      this.startTRS = null;
      // Snap-equal: skip undo for no-op drags.
      if (
        before.point.distanceToSquared(newPoint) < 1e-12 &&
        before.normal.distanceToSquared(newNormal) < 1e-12
      ) {
        this.notifyReadout(null);
        return;
      }
      applyPlanePose(plane, newPoint, newNormal);
      const ctx = this.ctx;
      const planeId = plane.id;
      const cmd: Command = {
        label: `Transform plane`,
        do: () => {
          const p = ctx.planes.get(planeId);
          if (!p) return;
          applyPlanePose(p, newPoint, newNormal);
          ctx.manager.requestRender();
        },
        undo: () => {
          const p = ctx.planes.get(planeId);
          if (!p) return;
          applyPlanePose(p, before.point, before.normal);
          ctx.manager.requestRender();
        },
      };
      ctx.history.recordApplied(cmd);
      this.notifyReadout(null);
      return;
    }

    if (!this.attachedObject || !this.startMatrix) {
      this.startMatrix = null;
      this.startTRS = null;
      this.notifyReadout(null);
      return;
    }
    const mesh = this.attachedObject.mesh;
    const before = this.startMatrix.clone();

    // Bake the anchor's transform into the mesh before sampling the final
    // matrix. Object3D.attach() reparents the mesh while preserving its
    // world transform — exactly what we want. We always attach via an
    // anchor now (default pivot = bbox centre), so this branch runs for
    // every drag.
    if (this.pivotAnchor) {
      this.ctx.stages.worldRoot.attach(mesh);
    }
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    const after = mesh.matrix.clone();

    // Restore the anchor so the gizmo keeps following the object centre
    // (or the user's chosen pivot) on subsequent drags. We snap the anchor
    // back to the freshly-recomputed default pivot (or the persistent
    // customPivot) and reparent the mesh underneath.
    if (this.pivotAnchor) {
      const nextPivot = this.customPivot ?? this.computeDefaultPivot(mesh);
      this.pivotAnchor.position.copy(nextPivot);
      this.pivotAnchor.quaternion.identity();
      this.pivotAnchor.scale.set(1, 1, 1);
      this.pivotAnchor.updateMatrix();
      this.pivotAnchor.attach(mesh);
      mesh.matrixAutoUpdate = true;
    }

    this.startMatrix = null;
    this.startTRS = null;

    // No-op drag — nothing to undo.
    if (matrixEquals(before, after)) {
      this.notifyReadout(null);
      return;
    }

    const ctx = this.ctx;
    const objId = this.attachedObject.id;
    const stageId = ctx.stages.getActiveId();

    // Persist the new pose into the active stage's member so the transform
    // is recalled when the user comes back to this stage. captureTransform
    // reads mesh.position/quaternion/scale which are now (post-bake) in
    // worldRoot-local space; if a pivot anchor is active we've already
    // baked above so the values are correct.
    const captureToStage = () => {
      if (!stageId) return;
      // If the mesh is currently under an anchor, temporarily lift it out
      // to read worldRoot-local TRS, then put it back.
      const hadAnchorParent = mesh.parent === this.pivotAnchor;
      if (hadAnchorParent) ctx.stages.worldRoot.attach(mesh);
      ctx.stages.captureTransform(stageId, objId, mesh);
      if (hadAnchorParent && this.pivotAnchor) this.pivotAnchor.attach(mesh);
    };
    captureToStage();

    const applyTo = (m: THREE.Mesh, matrix: THREE.Matrix4): void => {
      // If the gizmo's anchor still parents the mesh, lift it out first so
      // the worldRoot-space matrix lands correctly.
      if (this.pivotAnchor && m.parent === this.pivotAnchor) {
        ctx.stages.worldRoot.attach(m);
      }
      applyMatrix(m, matrix);
      // Re-seat the mesh under the anchor (gizmo follows the object).
      if (this.attachedObject?.id === objId && this.pivotAnchor) {
        const nextPivot = this.customPivot ?? this.computeDefaultPivot(m);
        this.pivotAnchor.position.copy(nextPivot);
        this.pivotAnchor.quaternion.identity();
        this.pivotAnchor.scale.set(1, 1, 1);
        this.pivotAnchor.updateMatrix();
        this.pivotAnchor.attach(m);
        m.matrixAutoUpdate = true;
      }
    };
    const cmd: Command = {
      label: `Transform ${this.mode}`,
      do: () => {
        const o = ctx.sceneObjects.get(objId);
        if (!o) return;
        applyTo(o.mesh, after);
        if (stageId) ctx.stages.captureTransform(stageId, objId, o.mesh);
        ctx.manager.requestRender();
      },
      undo: () => {
        const o = ctx.sceneObjects.get(objId);
        if (!o) return;
        applyTo(o.mesh, before);
        if (stageId) ctx.stages.captureTransform(stageId, objId, o.mesh);
        ctx.manager.requestRender();
      },
    };
    ctx.history.recordApplied(cmd);
    this.notifyReadout(null);
  }

  private emitReadout(): void {
    if (!this.controls?.dragging || !this.attachedObject || !this.startTRS) {
      return;
    }
    const m = this.attachedObject.mesh;
    let values: [number, number, number] = [0, 0, 0];
    if (this.mode === 'translate') {
      values = [
        m.position.x - this.startTRS.pos.x,
        m.position.y - this.startTRS.pos.y,
        m.position.z - this.startTRS.pos.z,
      ];
    } else {
      // Rotate: show Euler delta in degrees (per-axis).
      const eulerNow = new THREE.Euler().setFromQuaternion(m.quaternion);
      const eulerStart = new THREE.Euler().setFromQuaternion(this.startTRS.quat);
      values = [
        THREE.MathUtils.radToDeg(eulerNow.x - eulerStart.x),
        THREE.MathUtils.radToDeg(eulerNow.y - eulerStart.y),
        THREE.MathUtils.radToDeg(eulerNow.z - eulerStart.z),
      ];
    }
    this.notifyReadout({ mode: this.mode, values });
  }

  private notifyReadout(payload: TransformToolEvents['readout'] | null): void {
    const evt: TransformToolEvents['readout'] = payload ?? {
      mode: this.mode,
      values: null,
    };
    for (const fn of this.listeners) fn(evt);
  }

  private notifyMode(mode: TransformMode): void {
    for (const fn of this.modeListeners) fn(mode);
  }

  private notifySpace(space: TransformSpace): void {
    for (const fn of this.spaceListeners) fn(space);
  }

  private notifyAttached(id: string | null): void {
    for (const fn of this.attachListeners) fn(id);
  }

  private notifyPivot(): void {
    const has = this.customPivot !== null;
    for (const fn of this.pivotListeners) fn(has);
  }
}

function applyMatrix(mesh: THREE.Mesh, m: THREE.Matrix4): void {
  m.decompose(mesh.position, mesh.quaternion, mesh.scale);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
}

function matrixEquals(a: THREE.Matrix4, b: THREE.Matrix4): boolean {
  const ae = a.elements;
  const be = b.elements;
  for (let i = 0; i < 16; i++) {
    if (Math.abs(ae[i]! - be[i]!) > 1e-8) return false;
  }
  return true;
}

/**
 * Re-seat a plane to a new (point, normal) pair while preserving label/size.
 * The two-points-normal kind always works as a generic stash; we collapse the
 * origin into that representation on edit so subsequent recompute() preserves
 * the user's choices.
 */
function applyPlanePose(
  plane: Plane,
  point: THREE.Vector3,
  normal: THREE.Vector3,
): void {
  const n = normal.clone().normalize();
  // Pick two helper points coplanar with the new plane to preserve the
  // 2-points-normal origin shape used by most tools.
  const orth = Math.abs(n.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const t1 = orth.clone().sub(n.clone().multiplyScalar(orth.dot(n))).normalize().multiplyScalar(plane.size * 0.25);
  const p1 = point.clone().add(t1);
  const p2 = point.clone().sub(t1);
  // Mutate the plane's origin in place. Plane has no public setter for
  // arbitrary origin replacement, but we can call recompute through
  // translateAlongNormal + flipNormal won't suffice — we instead construct
  // a fresh origin via a tiny private hatch: setSize triggers recompute and
  // emits change. Here we directly assign on the private field via casting.
  type PlaneInternals = {
    _origin: import('../geometry/Plane').PlaneOrigin;
    recompute: () => void;
    emitChange: () => void;
  };
  const internals = plane as unknown as PlaneInternals;
  internals._origin = {
    kind: 'two-points-normal',
    p1,
    p2,
    normal: n,
  };
  internals.recompute();
  internals.emitChange();
}
