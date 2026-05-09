import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { Tool, ToolContext, ToolId } from './Tool';
import type { Command } from '../history/UndoStack';
import type { SceneObject } from '../scene/SceneObject';

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface TransformToolEvents {
  modeChange: { mode: TransformMode };
  readout: { mode: TransformMode; values: [number, number, number] | null };
  attached: { id: string | null };
}

const SNAP_TRANSLATE = 1; // mm
const SNAP_ROTATE = THREE.MathUtils.degToRad(5);
const SNAP_SCALE = 0.1;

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

  /** Snapshot of mesh.matrix at drag start, for undo + Esc cancel. */
  private startMatrix: THREE.Matrix4 | null = null;
  private startTRS: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 } | null = null;
  private attachedObject: SceneObject | null = null;

  /** Public so the React layer can read mode + readouts. */
  private mode: TransformMode = 'translate';
  private snapping = false;

  /** Listeners for the React layer. */
  private listeners = new Set<(e: TransformToolEvents['readout']) => void>();
  private modeListeners = new Set<(mode: TransformMode) => void>();
  private attachListeners = new Set<(id: string | null) => void>();

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
    const camera = ctx.manager.camera.activeCamera;
    const dom = ctx.manager.renderer.domElement;
    this.controls = new TransformControls(camera, dom);
    this.controls.setMode(this.mode);
    this.controls.setSize(0.9);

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
      if (dragging) this.onDragStart();
      else this.onDragEnd();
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

    // Attach to the currently-selected object (if any), and re-attach on
    // selection changes.
    this.attachToSelection(ctx.selection.getId());
    this.offSelectionChange = ctx.selection.bus.on('changed', (e) =>
      this.attachToSelection(e.id),
    );

    ctx.manager.requestRender();
  }

  deactivate(): void {
    if (!this.controls) return;
    this.offSelectionChange?.();
    this.offSelectionChange = null;
    for (const off of this.cleanupExtras) off();
    this.cleanupExtras.length = 0;
    // Always re-enable nav controls — they may have been disabled mid-drag.
    this.ctx.manager.camera.controls.enabled = true;
    try {
      this.controls.detach();
    } catch {
      /* noop */
    }
    this.ctx.manager.scene.remove(this.controls as unknown as THREE.Object3D);
    this.controls.dispose();
    this.controls = null;
    this.attachedObject = null;
    this.startMatrix = null;
    this.startTRS = null;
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

  setSnapping(enabled: boolean): void {
    this.snapping = enabled;
    if (!this.controls) return;
    if (enabled) {
      this.controls.translationSnap = SNAP_TRANSLATE;
      this.controls.rotationSnap = SNAP_ROTATE;
      this.controls.scaleSnap = SNAP_SCALE;
    } else {
      this.controls.translationSnap = null;
      this.controls.rotationSnap = null;
      this.controls.scaleSnap = null;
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

  onAttachedChange(fn: (id: string | null) => void): () => void {
    this.attachListeners.add(fn);
    return () => this.attachListeners.delete(fn);
  }

  // ---- Tool stubs (gizmo handles its own pointers) ----
  onPointerMove(_e: PointerEvent): boolean {
    return false;
  }
  onClick(_e: PointerEvent): boolean {
    return false;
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
    if (e.key === 's' || e.key === 'S') {
      this.setMode('scale');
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

  private attachToSelection(id: string | null): void {
    if (!this.controls) return;
    const obj = id ? this.ctx.sceneObjects.get(id) : null;
    if (obj) {
      // Make sure the mesh respects matrix updates from TransformControls.
      obj.mesh.matrixAutoUpdate = true;
      this.controls.attach(obj.mesh);
      this.attachedObject = obj;
    } else {
      this.controls.detach();
      this.attachedObject = null;
    }
    this.notifyAttached(id);
    this.ctx.manager.requestRender();
  }

  private onDragStart(): void {
    if (!this.attachedObject) return;
    const m = this.attachedObject.mesh;
    this.startMatrix = m.matrix.clone();
    this.startTRS = {
      pos: m.position.clone(),
      quat: m.quaternion.clone(),
      scale: m.scale.clone(),
    };
  }

  private onDragEnd(): void {
    if (!this.attachedObject || !this.startMatrix) {
      this.startMatrix = null;
      this.startTRS = null;
      this.notifyReadout(null);
      return;
    }
    const mesh = this.attachedObject.mesh;
    // Bake the current matrix into a static one and stop auto-update so we
    // match how loaded meshes are configured.
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    const before = this.startMatrix.clone();
    const after = mesh.matrix.clone();
    this.startMatrix = null;
    this.startTRS = null;

    // No-op drag — nothing to undo.
    if (matrixEquals(before, after)) {
      this.notifyReadout(null);
      return;
    }

    const ctx = this.ctx;
    const objId = this.attachedObject.id;
    const cmd: Command = {
      label: `Transform ${this.mode}`,
      do: () => {
        const o = ctx.sceneObjects.get(objId);
        if (!o) return;
        applyMatrix(o.mesh, after);
        ctx.manager.requestRender();
      },
      undo: () => {
        const o = ctx.sceneObjects.get(objId);
        if (!o) return;
        applyMatrix(o.mesh, before);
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
    } else if (this.mode === 'rotate') {
      // Show Euler delta in degrees (per-axis).
      const eulerNow = new THREE.Euler().setFromQuaternion(m.quaternion);
      const eulerStart = new THREE.Euler().setFromQuaternion(this.startTRS.quat);
      values = [
        THREE.MathUtils.radToDeg(eulerNow.x - eulerStart.x),
        THREE.MathUtils.radToDeg(eulerNow.y - eulerStart.y),
        THREE.MathUtils.radToDeg(eulerNow.z - eulerStart.z),
      ];
    } else {
      values = [
        m.scale.x / Math.max(this.startTRS.scale.x, 1e-6),
        m.scale.y / Math.max(this.startTRS.scale.y, 1e-6),
        m.scale.z / Math.max(this.startTRS.scale.z, 1e-6),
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

  private notifyAttached(id: string | null): void {
    for (const fn of this.attachListeners) fn(id);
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
