import * as THREE from 'three';
import { nanoid } from 'nanoid';
import type { Tool, ToolContext, ToolId } from './Tool';
import type { Command } from '../history/UndoStack';
import type { CSGService } from '../csg/CSGService';
import { geometryToPayload } from '../csg/CSGService';
import type { BooleanOp, BooleanResultOk } from '../csg/csgApi';
import type { SceneObject } from '../scene/SceneObject';
import { SceneObject as SceneObjectClass } from '../scene/SceneObject';
import { nextColor } from '../loaders/colorPalette';
import type { StageRegistry } from '../stages/StageRegistry';

function unionMemberships(stages: StageRegistry, ...objectIds: string[]): string[] {
  const set = new Set<string>();
  for (const stage of stages.list()) {
    for (const id of objectIds) {
      if (stage.hasMember(id)) {
        set.add(stage.id);
        break;
      }
    }
  }
  return Array.from(set);
}

export type BooleanStep = 'pick-a' | 'pick-b' | 'choose-op';
export type ResultMode = 'keep-all' | 'replace-a';

export interface BooleanToolState {
  step: BooleanStep;
  aId: string | null;
  bId: string | null;
  op: BooleanOp | null;
  resultMode: ResultMode;
  /** True while a preview op is in flight in the worker. */
  computing: boolean;
  /** True if the latest preview result was empty geometry. */
  emptyResult: boolean;
  /** Pre-flight watertight estimates for current A / B. */
  preflight: {
    aWatertight: boolean | null;
    bWatertight: boolean | null;
    aBoundaryEdges: number;
    bBoundaryEdges: number;
  };
}

export interface BooleanToolEvents {
  state: BooleanToolState;
  notice: { message: string };
}

const PREVIEW_COLOR = 0xf37021;

/**
 * Three-step boolean op tool.
 *   Step 1: pick first mesh (A)
 *   Step 2: pick second mesh (B)
 *   Step 3: choose op + preview + apply
 *
 * Mesh hits during step 1/2 are intercepted via onClick(). Annotation/plane
 * hits are ignored during pick steps; ToolManager.selection precedence
 * handles the routing.
 */
export class BooleanTool implements Tool {
  readonly id: ToolId = 'boolean';

  private ctx!: ToolContext;
  private csg: CSGService;
  private state: BooleanToolState = this.initialState();
  private listeners = new Set<(s: BooleanToolState) => void>();
  private noticeListeners = new Set<(n: { message: string }) => void>();

  /** Latest preview's resulting payload, kept around for Apply. */
  private latestPreview: BooleanResultOk | null = null;
  private latestPreviewOpId: string | null = null;

  /** The mesh used to render the preview. Single-instance, replaced each preview. */
  private previewMesh: THREE.Mesh | null = null;

  constructor(csg: CSGService) {
    this.csg = csg;
  }

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
    this.state = this.initialState();
    // If a SceneObject is currently selected, seed it as A.
    const sel = ctx.selection.get();
    if (sel) {
      this.state.aId = sel.id;
      this.state.step = 'pick-b';
    }
    this.notify();
  }

  deactivate(): void {
    this.clearPreview();
    this.restoreOperandVisibility();
    this.state = this.initialState();
    this.latestPreview = null;
    this.latestPreviewOpId = null;
    this.notify();
  }

  getState(): BooleanToolState {
    return { ...this.state };
  }

  onState(fn: (s: BooleanToolState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onNotice(fn: (n: { message: string }) => void): () => void {
    this.noticeListeners.add(fn);
    return () => this.noticeListeners.delete(fn);
  }

  // ---- Public actions used by the React panel ----

  swap(): void {
    if (!this.state.aId || !this.state.bId) return;
    const tmp = this.state.aId;
    this.state.aId = this.state.bId;
    this.state.bId = tmp;
    this.invalidatePreview();
    this.maybePreview();
  }

  setOp(op: BooleanOp): void {
    if (op === this.state.op) return;
    this.state.op = op;
    this.notify();
    this.maybePreview();
  }

  setResultMode(mode: ResultMode): void {
    if (mode === this.state.resultMode) return;
    this.state.resultMode = mode;
    this.notify();
  }

  reset(): void {
    this.clearPreview();
    this.restoreOperandVisibility();
    this.state = this.initialState();
    this.latestPreview = null;
    this.latestPreviewOpId = null;
    this.notify();
  }

  /** Walk back one step. Returns true if still inside the tool. */
  back(): boolean {
    if (this.state.step === 'choose-op') {
      this.clearPreview();
      this.restoreOperandVisibility();
      this.state.op = null;
      this.state.bId = null;
      this.state.step = 'pick-b';
      this.latestPreview = null;
      this.latestPreviewOpId = null;
      this.notify();
      return true;
    }
    if (this.state.step === 'pick-b') {
      this.state.aId = null;
      this.state.step = 'pick-a';
      this.notify();
      return true;
    }
    return false;
  }

  /** Apply the current preview based on resultMode. Returns true on success. */
  async apply(): Promise<boolean> {
    if (!this.latestPreview || !this.state.op || !this.state.aId || !this.state.bId) {
      return false;
    }
    if (this.latestPreview.payload.triangleCount === 0) {
      this.notice('Result is empty — meshes do not overlap.');
      return false;
    }
    const a = this.ctx.sceneObjects.get(this.state.aId);
    const b = this.ctx.sceneObjects.get(this.state.bId);
    if (!a || !b) {
      this.notice('One of the operands no longer exists.');
      return false;
    }

    const payload = this.latestPreview.payload;
    const op = this.state.op;
    const mode = this.state.resultMode;

    // Build the result mesh data on the main thread.
    const newGeometry = this.buildGeometryFromPayload(payload);

    // Stop previewing — the result becomes "real" now.
    this.clearPreview();
    this.restoreOperandVisibility();

    if (mode === 'keep-all') {
      this.applyKeepAll(a, b, newGeometry, op);
    } else {
      this.applyReplaceA(a, newGeometry, payload.triangleCount, op);
    }

    // Reset to step 1 so the user can chain another op.
    this.state = this.initialState();
    this.latestPreview = null;
    this.latestPreviewOpId = null;
    this.notify();
    this.ctx.manager.requestRender();
    return true;
  }

  // ---- Tool interface ----
  onPointerMove(_e: PointerEvent): boolean {
    return false;
  }

  onClick(_e: PointerEvent): boolean {
    // Pick A / B from mesh selection. ToolManager has already called
    // selection.select(id) before us; we only need to consume that state.
    const sel = this.ctx.selection.get();
    if (!sel) return false;
    if (this.state.step === 'pick-a') {
      this.state.aId = sel.id;
      this.state.step = 'pick-b';
      this.notify();
      return true;
    }
    if (this.state.step === 'pick-b') {
      if (sel.id === this.state.aId) {
        this.notice('B must be different from A — pick another mesh.');
        return true;
      }
      if (sel.stageId !== this.ctx.sceneObjects.get(this.state.aId!)?.stageId) {
        this.notice('A and B must be in the same stage.');
        return true;
      }
      this.state.bId = sel.id;
      this.state.step = 'choose-op';
      this.notify();
      return true;
    }
    return false;
  }

  onPointerUp(_e: PointerEvent): boolean {
    return false;
  }
  onDoubleClick(_e: PointerEvent): boolean {
    return false;
  }

  onKeyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') {
      const stayed = this.back();
      // If back() returned false at step 1, ToolManager will deactivate the tool.
      return stayed;
    }
    if (this.state.step !== 'choose-op') return false;
    if (e.key === '1') {
      this.setOp('union');
      return true;
    }
    if (e.key === '2') {
      this.setOp('subtract');
      return true;
    }
    if (e.key === '3') {
      this.setOp('intersect');
      return true;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      this.swap();
      return true;
    }
    if (e.key === 'Enter') {
      void this.apply();
      return true;
    }
    return false;
  }

  // ---- Internals ----

  private initialState(): BooleanToolState {
    return {
      step: 'pick-a',
      aId: null,
      bId: null,
      op: null,
      resultMode: 'keep-all',
      computing: false,
      emptyResult: false,
      preflight: {
        aWatertight: null,
        bWatertight: null,
        aBoundaryEdges: 0,
        bBoundaryEdges: 0,
      },
    };
  }

  private notify(): void {
    for (const fn of this.listeners) fn({ ...this.state });
  }

  private notice(message: string): void {
    if (typeof console !== 'undefined') {
      console.warn('[BooleanTool]', message);
    }
    for (const fn of this.noticeListeners) fn({ message });
  }

  private invalidatePreview(): void {
    this.latestPreview = null;
    this.clearPreview();
    this.restoreOperandVisibility();
  }

  private clearPreview(): void {
    if (!this.previewMesh) return;
    this.previewMesh.removeFromParent();
    if (this.previewMesh.geometry) this.previewMesh.geometry.dispose();
    if (this.previewMesh.material instanceof THREE.Material) {
      this.previewMesh.material.dispose();
    }
    this.previewMesh = null;
  }

  private hideOperands(): void {
    const a = this.state.aId
      ? this.ctx.sceneObjects.get(this.state.aId)
      : null;
    const b = this.state.bId
      ? this.ctx.sceneObjects.get(this.state.bId)
      : null;
    if (a) a.mesh.visible = false;
    if (b) b.mesh.visible = false;
  }

  private restoreOperandVisibility(): void {
    const a = this.state.aId
      ? this.ctx.sceneObjects.get(this.state.aId)
      : null;
    const b = this.state.bId
      ? this.ctx.sceneObjects.get(this.state.bId)
      : null;
    // Restore based on the SceneObject's logical visibility flag, not just to
    // true — user may have hidden them deliberately.
    if (a) a.mesh.visible = a.visible;
    if (b) b.mesh.visible = b.visible;
  }

  private async maybePreview(): Promise<void> {
    if (this.state.step !== 'choose-op' || !this.state.op || !this.state.aId || !this.state.bId) {
      return;
    }
    const a = this.ctx.sceneObjects.get(this.state.aId);
    const b = this.ctx.sceneObjects.get(this.state.bId);
    if (!a || !b) return;

    this.state.computing = true;
    this.state.emptyResult = false;
    this.notify();

    const opId = this.csg.nextOpId();
    this.latestPreviewOpId = opId;

    const aPayload = geometryToPayload(a.mesh.geometry, 'A');
    const bPayload = geometryToPayload(b.mesh.geometry, 'B');
    a.mesh.updateMatrixWorld(true);
    b.mesh.updateMatrixWorld(true);

    try {
      const result = await this.csg.booleanOp({
        opId,
        a: aPayload,
        aMatrix: a.mesh.matrixWorld.toArray(),
        b: bPayload,
        bMatrix: b.mesh.matrixWorld.toArray(),
        op: this.state.op,
      });

      // Stale result — newer op was issued.
      if (this.latestPreviewOpId !== opId) return;
      this.state.computing = false;

      if (!result.ok) {
        this.notice(`Boolean op failed: ${result.reason}`);
        this.notify();
        return;
      }

      this.latestPreview = result;
      this.state.preflight.aWatertight = result.preflight.aWatertight;
      this.state.preflight.bWatertight = result.preflight.bWatertight;
      this.state.preflight.aBoundaryEdges = result.preflight.aBoundaryEdges;
      this.state.preflight.bBoundaryEdges = result.preflight.bBoundaryEdges;

      if (result.payload.triangleCount === 0) {
        this.state.emptyResult = true;
        this.clearPreview();
        this.restoreOperandVisibility();
        this.notify();
        return;
      }

      this.renderPreview(result);
      this.hideOperands();
      this.notify();
      this.ctx.manager.requestRender();
    } catch (err) {
      this.state.computing = false;
      const msg = err instanceof Error ? err.message : String(err);
      this.notice(`Boolean op error: ${msg}`);
      this.notify();
    }
  }

  private renderPreview(result: BooleanResultOk): void {
    this.clearPreview();
    const geom = this.buildGeometryFromPayload(result.payload);
    const mat = new THREE.MeshStandardMaterial({
      color: PREVIEW_COLOR,
      roughness: 0.4,
      metalness: 0.05,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.userData.toolRaycast = 'skip';
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix(); // identity — geometry is already world-space
    mesh.renderOrder = 8;
    // Preview lives under worldRoot so the mesh inherits any selected stage
    // transform space; will be torn down via tool deactivation on stage swap.
    this.ctx.stages.worldRoot.add(mesh);
    this.previewMesh = mesh;
  }

  private buildGeometryFromPayload(payload: {
    positions: Float32Array;
    normals: Float32Array | null;
    indices: Uint32Array | null;
  }): THREE.BufferGeometry {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.BufferAttribute(payload.positions, 3),
    );
    if (payload.normals && payload.normals.length === payload.positions.length) {
      geom.setAttribute(
        'normal',
        new THREE.BufferAttribute(payload.normals, 3),
      );
    }
    if (payload.indices) {
      geom.setIndex(new THREE.BufferAttribute(payload.indices, 1));
    }
    if (!geom.getAttribute('normal')) {
      geom.computeVertexNormals();
    }
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    if (typeof geom.computeBoundsTree === 'function') {
      try {
        geom.computeBoundsTree();
      } catch {
        /* noop */
      }
    }
    return geom;
  }

  private applyKeepAll(
    a: SceneObject,
    b: SceneObject,
    newGeometry: THREE.BufferGeometry,
    op: BooleanOp,
  ): void {
    const ctx = this.ctx;
    const trackedGeom = ctx.manager.registry.track(newGeometry);
    const color = nextColor(Math.floor(Math.random() * 1000));
    const material = ctx.manager.registry.track(
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.55,
        metalness: 0.05,
        flatShading: false,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(trackedGeom, material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();

    const triangleCount = (() => {
      if (newGeometry.index) return newGeometry.index.count / 3;
      const pos = newGeometry.getAttribute('position');
      return pos ? pos.count / 3 : 0;
    })();

    const id = nanoid(10);
    const fileName = `${a.fileName} ${opSymbol(op)} ${b.fileName}`;
    const newObj = new SceneObjectClass({
      id,
      fileName,
      ext: 'stl',
      mesh,
      stageId: a.stageId,
      collectionId: a.collectionId,
      triangleCount,
      initialColor: color,
      onMutate: ctx.sceneObjects.onObjectMutate,
      source: 'derived',
    });
    // Inherit membership from the union of operand memberships.
    const inheritedStageIds = unionMemberships(ctx.stages, a.id, b.id);
    ctx.sceneObjects.add(newObj, inheritedStageIds.length > 0 ? inheritedStageIds : undefined);
    ctx.selection.select(id);

    const cmd: Command = {
      label: `Boolean ${op} (keep all)`,
      do: () => {
        if (!ctx.sceneObjects.get(id)) {
          // Redo of a keep-all is a no-op since the geometry was already disposed.
          // We accept that redo of a deleted derived object isn't supported.
        }
      },
      undo: () => {
        ctx.sceneObjects.remove(id);
      },
    };
    ctx.history.recordApplied(cmd);
  }

  private applyReplaceA(
    a: SceneObject,
    newGeometry: THREE.BufferGeometry,
    newTriangleCount: number,
    op: BooleanOp,
  ): void {
    const ctx = this.ctx;

    // Snapshot A's transform + previous geometry for undo.
    const beforePos = a.mesh.position.clone();
    const beforeQuat = a.mesh.quaternion.clone();
    const beforeScale = a.mesh.scale.clone();
    const beforeTriCount = a.triangleCount;

    // Track new geometry. The old geometry is held by the undo command.
    ctx.manager.registry.track(newGeometry);
    const oldGeometry = a.replaceGeometry(newGeometry, newTriangleCount);

    // Geometry is in world space — reset A's transform to identity.
    a.mesh.position.set(0, 0, 0);
    a.mesh.quaternion.identity();
    a.mesh.scale.set(1, 1, 1);
    a.mesh.matrixAutoUpdate = false;
    a.mesh.updateMatrix();

    // Optional: rename A to reflect the op.
    const previousName = a.fileName;
    a.setFileName(`${previousName} ${opSymbol(op)} (${op})`);

    // Refresh selection highlight with new geometry.
    if (ctx.selection.getId() === a.id) ctx.selection.refresh();

    const aId = a.id;
    const cmd: Command = {
      label: `Boolean ${op} (replace A)`,
      do: () => {
        const obj = ctx.sceneObjects.get(aId);
        if (!obj) return;
        obj.replaceGeometry(newGeometry, newTriangleCount);
        obj.mesh.position.set(0, 0, 0);
        obj.mesh.quaternion.identity();
        obj.mesh.scale.set(1, 1, 1);
        obj.mesh.matrixAutoUpdate = false;
        obj.mesh.updateMatrix();
        ctx.manager.requestRender();
      },
      undo: () => {
        const obj = ctx.sceneObjects.get(aId);
        if (!obj) return;
        obj.replaceGeometry(oldGeometry, beforeTriCount);
        obj.mesh.position.copy(beforePos);
        obj.mesh.quaternion.copy(beforeQuat);
        obj.mesh.scale.copy(beforeScale);
        obj.mesh.matrixAutoUpdate = false;
        obj.mesh.updateMatrix();
        obj.setFileName(previousName);
        ctx.selection.refresh();
        ctx.manager.requestRender();
      },
    };
    ctx.history.recordApplied(cmd);
  }
}

function opSymbol(op: BooleanOp): string {
  switch (op) {
    case 'union':
      return '∪';
    case 'subtract':
      return '−';
    case 'intersect':
      return '∩';
  }
}
