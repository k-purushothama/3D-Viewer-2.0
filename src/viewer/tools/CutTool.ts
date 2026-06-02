import * as THREE from 'three';
import type { Tool, ToolContext, ToolId } from './Tool';
import type { CSGService } from '../csg/CSGService';
import { geometryToPayload } from '../csg/CSGService';
import type { Plane } from '../geometry/Plane';
import type { SceneObject } from '../scene/SceneObject';
import { boxDiagonal } from '../geometry/planeMath';
import type { Command } from '../history/UndoStack';

export type CutSide = 'positive' | 'negative';
export type CutMode = 'single' | 'between';
/**
 * Strategy used in 'between' mode:
 *   - 'slab': auto-keep the slab between the two planes (centroid-aware).
 *     Flipping a plane has no effect.
 *   - 'normals': use each plane's +normal direction as the kept side. Flip a
 *     plane to invert which side it cuts. With both planes' normals pointing
 *     INWARD you keep the slab; with both pointing OUTWARD you keep the
 *     outside (slab is removed).
 */
export type CutBetweenStrategy = 'slab' | 'normals';

export interface CutToolState {
  /** Mesh being cut (A). */
  targetId: string | null;
  /** Cutting strategy: single half-space or slab between two planes. */
  mode: CutMode;
  /** Primary plane id (also the only one used in 'single' mode). */
  planeId: string | null;
  /** Second plane id, only used when mode is 'between'. */
  planeBId: string | null;
  /** Which side of plane A to KEEP (single mode only). */
  side: CutSide;
  /** Slab strategy when mode='between'. */
  betweenStrategy: CutBetweenStrategy;
  /** True while the worker is processing the cut. */
  computing: boolean;
}

export interface CutToolEvents {
  state: CutToolState;
  notice: { message: string; kind: 'info' | 'warning' | 'error' | 'success' };
}

/**
 * Destructive plane cut. Subtracts a half-space brush (a giant box covering
 * the discarded side) from the target mesh via the existing CSG worker.
 *
 * Result replaces the target's geometry in place; previous geometry is held
 * in the undo command for restoration.
 */
export class CutTool implements Tool {
  readonly id: ToolId = 'cut';

  private ctx!: ToolContext;
  private csg: CSGService;
  private state: CutToolState = {
    targetId: null,
    mode: 'single',
    planeId: null,
    planeBId: null,
    side: 'positive',
    betweenStrategy: 'slab',
    computing: false,
  };

  private listeners = new Set<(s: CutToolState) => void>();
  private noticeListeners = new Set<(n: CutToolEvents['notice']) => void>();
  private offSelectionChange: (() => void) | null = null;
  private offPlaneSelected: (() => void) | null = null;
  private offPlaneRemoved: (() => void) | null = null;
  private offObjectRemoved: (() => void) | null = null;

  constructor(csg: CSGService) {
    this.csg = csg;
  }

  activate(ctx: ToolContext): void {
    this.ctx = ctx;

    // Pre-fill from existing selections.
    this.state = {
      targetId: ctx.selection.getId(),
      mode: 'single',
      planeId: ctx.planes.getSelectedId(),
      planeBId: null,
      side: 'positive',
      betweenStrategy: 'slab',
      computing: false,
    };

    this.offSelectionChange = ctx.selection.bus.on('changed', (e) => {
      if (e.id) {
        this.state.targetId = e.id;
        this.notify();
      }
    });
    this.offPlaneSelected = ctx.planes.bus.on('selected', (e) => {
      if (e.id) {
        this.state.planeId = e.id;
        this.notify();
      }
    });
    this.offPlaneRemoved = ctx.planes.bus.on('removed', (e) => {
      let touched = false;
      if (this.state.planeId === e.id) {
        this.state.planeId = null;
        touched = true;
      }
      if (this.state.planeBId === e.id) {
        this.state.planeBId = null;
        touched = true;
      }
      if (touched) this.notify();
    });
    this.offObjectRemoved = ctx.sceneObjects.bus.on('removed', (e) => {
      if (this.state.targetId === e.id) {
        this.state.targetId = null;
        this.notify();
      }
    });

    this.notify();
  }

  deactivate(): void {
    this.offSelectionChange?.();
    this.offPlaneSelected?.();
    this.offPlaneRemoved?.();
    this.offObjectRemoved?.();
    this.offSelectionChange = null;
    this.offPlaneSelected = null;
    this.offPlaneRemoved = null;
    this.offObjectRemoved = null;
    this.state = {
      targetId: null,
      mode: 'single',
      planeId: null,
      planeBId: null,
      side: 'positive',
      betweenStrategy: 'slab',
      computing: false,
    };
    this.notify();
  }

  getState(): CutToolState {
    return { ...this.state };
  }

  onState(fn: (s: CutToolState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onNotice(fn: (n: CutToolEvents['notice']) => void): () => void {
    this.noticeListeners.add(fn);
    return () => this.noticeListeners.delete(fn);
  }

  setSide(side: CutSide): void {
    if (side === this.state.side) return;
    this.state.side = side;
    this.notify();
  }

  setTarget(id: string | null): void {
    this.state.targetId = id;
    this.notify();
  }

  setPlane(id: string | null): void {
    this.state.planeId = id;
    this.notify();
  }

  setPlaneB(id: string | null): void {
    this.state.planeBId = id;
    this.notify();
  }

  setMode(mode: CutMode): void {
    if (this.state.mode === mode) return;
    this.state.mode = mode;
    if (mode === 'single') this.state.planeBId = null;
    this.notify();
  }

  setBetweenStrategy(strategy: CutBetweenStrategy): void {
    if (this.state.betweenStrategy === strategy) return;
    this.state.betweenStrategy = strategy;
    this.notify();
  }

  // ---- Tool interface ----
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
    if (e.key === 'Enter' && this.canApply() && !this.state.computing) {
      void this.apply();
      return true;
    }
    return false;
  }

  canApply(): boolean {
    if (!this.state.targetId || !this.state.planeId) return false;
    if (this.state.mode === 'between' && !this.state.planeBId) return false;
    if (
      this.state.mode === 'between' &&
      this.state.planeBId === this.state.planeId
    ) {
      return false;
    }
    return true;
  }

  /** Run the cut and replace the target mesh's geometry. */
  async apply(): Promise<boolean> {
    if (!this.canApply() || this.state.computing) return false;
    const target = this.ctx.sceneObjects.get(this.state.targetId!);
    const planeA = this.ctx.planes.get(this.state.planeId!);
    if (!target || !planeA) return false;
    const planeB =
      this.state.mode === 'between' && this.state.planeBId
        ? this.ctx.planes.get(this.state.planeBId)
        : null;

    this.state.computing = true;
    this.notify();

    const tempMeshes: THREE.Mesh[] = [];
    try {
      const stageBox = this.ctx.stages.getActiveBoundingBox();

      if (this.state.mode === 'single' || !planeB) {
        const halfSpaceMesh = this.buildHalfSpace(stageBox, planeA, this.state.side);
        tempMeshes.push(halfSpaceMesh);
        target.mesh.updateMatrixWorld(true);
        halfSpaceMesh.updateMatrixWorld(true);

        const result = await this.csg.booleanOp({
          opId: this.csg.nextOpId(),
          a: geometryToPayload(target.mesh.geometry, 'cut-target'),
          aMatrix: target.mesh.matrixWorld.toArray(),
          b: geometryToPayload(halfSpaceMesh.geometry, 'cut-halfspace'),
          bMatrix: halfSpaceMesh.matrixWorld.toArray(),
          op: 'subtract',
        });

        if (!result.ok) {
          this.notice(`Cut failed: ${result.reason}`, 'error');
          return false;
        }
        if (result.payload.triangleCount === 0) {
          this.notice(
            'Cut result is empty — the plane removed the entire mesh.',
            'warning',
          );
          return false;
        }
        this.commitReplaceA(target, result.payload, `cut · ${planeA.label}`);
        this.notice(`Cut applied to "${target.fileName}".`, 'success');
        return true;
      }

      // Between two planes. Two strategies:
      //   - 'slab' (default): auto-pick each plane's kept side so it faces
      //     the OTHER plane. This always preserves the slab between them,
      //     regardless of how the user has flipped the plane normals.
      //   - 'normals': arrow on each plane indicates the KEPT direction.
      //     We compute a discard brush as the intersection of the two
      //     -n half-spaces and subtract it from the mesh. With both arrows
      //     pointing OUTWARD (away from each other), the discard brush is
      //     the slab between the planes — so the slab is removed and the
      //     outside is preserved. Flipping either plane changes the cut.
      if (this.state.betweenStrategy === 'normals') {
        return await this.applyNormalsStrategy(
          target,
          planeA,
          planeB,
          stageBox,
          tempMeshes,
        );
      }

      const aSide: CutSide = pickKeepSideTowards(planeA, planeB);
      const bSide: CutSide = pickKeepSideTowards(planeB, planeA);

      const halfA = this.buildHalfSpace(stageBox, planeA, aSide);
      tempMeshes.push(halfA);
      target.mesh.updateMatrixWorld(true);
      halfA.updateMatrixWorld(true);

      const r1 = await this.csg.booleanOp({
        opId: this.csg.nextOpId(),
        a: geometryToPayload(target.mesh.geometry, 'cut-target'),
        aMatrix: target.mesh.matrixWorld.toArray(),
        b: geometryToPayload(halfA.geometry, 'cut-halfspaceA'),
        bMatrix: halfA.matrixWorld.toArray(),
        op: 'subtract',
      });
      if (!r1.ok) {
        this.notice(`Cut failed: ${r1.reason}`, 'error');
        return false;
      }
      if (r1.payload.triangleCount === 0) {
        this.notice(
          'Cut result is empty after first plane — slab missed the mesh.',
          'warning',
        );
        return false;
      }

      const intermediate = this.buildGeometryFromPayload(r1.payload);
      const intermediateMatrix = new THREE.Matrix4().identity();

      const halfB = this.buildHalfSpace(stageBox, planeB, bSide);
      tempMeshes.push(halfB);
      halfB.updateMatrixWorld(true);

      const r2 = await this.csg.booleanOp({
        opId: this.csg.nextOpId(),
        a: geometryToPayload(intermediate, 'cut-intermediate'),
        aMatrix: intermediateMatrix.toArray(),
        b: geometryToPayload(halfB.geometry, 'cut-halfspaceB'),
        bMatrix: halfB.matrixWorld.toArray(),
        op: 'subtract',
      });
      // Free the intermediate buffer geometry now that we're done with it.
      intermediate.dispose();

      if (!r2.ok) {
        this.notice(`Cut failed: ${r2.reason}`, 'error');
        return false;
      }
      if (r2.payload.triangleCount === 0) {
        this.notice(
          'Cut result is empty — the slab removed everything.',
          'warning',
        );
        return false;
      }

      this.commitReplaceA(
        target,
        r2.payload,
        `cut · ${planeA.label} ↔ ${planeB.label}`,
      );
      this.notice(`Slab cut applied to "${target.fileName}".`, 'success');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.notice(`Cut failed: ${message}`, 'error');
      return false;
    } finally {
      for (const m of tempMeshes) {
        m.geometry.dispose();
        if (m.material instanceof THREE.Material) m.material.dispose();
      }
      this.state.computing = false;
      this.notify();
    }
  }

  // ---- Internals ----

  /**
   * 'normals' strategy — the inverse of 'slab' mode: removes the slab
   * between the two planes and keeps everything outside.
   *
   * Despite the name, the algorithm doesn't depend on the direction of
   * plane.normal — flipping a plane has no effect on this cut. We always
   * build the geometric slab brush as the intersection of the half-spaces
   * pointing FROM each plane TOWARD the other (regardless of normals), then
   * subtract that brush from the mesh. This makes the behaviour predictable
   * regardless of how the user oriented the planes when creating them.
   */
  private async applyNormalsStrategy(
    target: SceneObject,
    planeA: Plane,
    planeB: Plane,
    stageBox: THREE.Box3,
    tempMeshes: THREE.Mesh[],
  ): Promise<boolean> {
    // The half-space of A facing B's centroid + the half-space of B facing
    // A's centroid intersect to form the slab between them. This is exactly
    // what 'slab' mode keeps; here we use it as the brush to SUBTRACT.
    //
    // NOTE: buildHalfSpace() returns the box on the side OPPOSITE its
    // `keepSide` argument (it's built to be the DISCARD brush for the
    // subtract-the-outside path). To get a brush that COVERS the region
    // facing the other plane (i.e. the slab between them), we must pass the
    // side facing AWAY from the other plane and let buildHalfSpace flip it.
    // Passing the toward-side directly would build the two OUTER half-spaces,
    // whose intersection is empty (parallel planes) or a stray outer wedge
    // (crossing planes) — producing a "successful" cut that removes nothing.
    const aSide = flipSide(pickKeepSideTowards(planeA, planeB));
    const bSide = flipSide(pickKeepSideTowards(planeB, planeA));
    const halfA = this.buildHalfSpace(stageBox, planeA, aSide);
    const halfB = this.buildHalfSpace(stageBox, planeB, bSide);
    tempMeshes.push(halfA, halfB);
    halfA.updateMatrixWorld(true);
    halfB.updateMatrixWorld(true);

    // Step 1: slab brush = halfA ∩ halfB (CSG intersect).
    const intersectResult = await this.csg.booleanOp({
      opId: this.csg.nextOpId(),
      a: geometryToPayload(halfA.geometry, 'cut-halfA'),
      aMatrix: halfA.matrixWorld.toArray(),
      b: geometryToPayload(halfB.geometry, 'cut-halfB'),
      bMatrix: halfB.matrixWorld.toArray(),
      op: 'intersect',
    });
    if (!intersectResult.ok) {
      this.notice(`Cut failed: ${intersectResult.reason}`, 'error');
      return false;
    }
    if (intersectResult.payload.triangleCount === 0) {
      this.notice(
        'Planes don\'t overlap — no slab to remove. Adjust the planes so they bracket the area you want to cut.',
        'warning',
      );
      return false;
    }

    // Step 2: subtract the brush from the target mesh.
    const brushGeom = this.buildGeometryFromPayload(intersectResult.payload);
    target.mesh.updateMatrixWorld(true);
    const cutResult = await this.csg.booleanOp({
      opId: this.csg.nextOpId(),
      a: geometryToPayload(target.mesh.geometry, 'cut-target'),
      aMatrix: target.mesh.matrixWorld.toArray(),
      b: geometryToPayload(brushGeom, 'cut-brush'),
      bMatrix: new THREE.Matrix4().identity().toArray(),
      op: 'subtract',
    });
    brushGeom.dispose();

    if (!cutResult.ok) {
      this.notice(`Cut failed: ${cutResult.reason}`, 'error');
      return false;
    }
    if (cutResult.payload.triangleCount === 0) {
      this.notice(
        'Cut result is empty — the slab covered the entire mesh.',
        'warning',
      );
      return false;
    }

    this.commitReplaceA(
      target,
      cutResult.payload,
      `cut · slab(${planeA.label}, ${planeB.label})`,
    );
    this.notice(`Slab removed from "${target.fileName}".`, 'success');
    return true;
  }

  /**
   * Build a giant axis-aligned-ish box covering the half-space we want to
   * subtract from the target. The discarded direction is `+normal` for
   * "keep -n" mode and `-normal` for "keep +n" mode (we subtract the
   * opposite of the kept side).
   */
  private buildHalfSpace(
    stageBox: THREE.Box3,
    plane: Plane,
    keepSide: CutSide,
  ): THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> {
    const diag = boxDiagonal(stageBox);
    const size = Math.max(diag * 3, 100);

    // The kept side keeps `(x - p) · n` of one sign; the box covers the
    // opposite side starting at the plane.
    const discardDir =
      keepSide === 'positive'
        ? plane.normal.clone().negate()
        : plane.normal.clone();
    discardDir.normalize();

    const geometry = new THREE.BoxGeometry(size, size, size);
    const material = new THREE.MeshBasicMaterial();
    const mesh = new THREE.Mesh(geometry, material);

    // Rotate +Z to discardDir so the box's near face lies on the plane.
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      discardDir,
    );
    mesh.quaternion.copy(q);

    // Center the box at plane.point + discardDir * size/2 so its near face
    // (the +Z face in local space) sits exactly on the plane.
    mesh.position.copy(plane.point).addScaledVector(discardDir, size / 2);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }

  private commitReplaceA(
    target: SceneObject,
    payload: import('../loaders/types').ParsedGeometryPayload,
    labelSuffix: string,
  ): void {
    const ctx = this.ctx;

    const beforePos = target.mesh.position.clone();
    const beforeQuat = target.mesh.quaternion.clone();
    const beforeScale = target.mesh.scale.clone();
    const beforeTriCount = target.triangleCount;
    const beforeName = target.fileName;

    const newGeometry = this.buildGeometryFromPayload(payload);
    ctx.manager.registry.track(newGeometry);
    const oldGeometry = target.replaceGeometry(newGeometry, payload.triangleCount);

    // Result is in world space — reset the target's transform.
    target.mesh.position.set(0, 0, 0);
    target.mesh.quaternion.identity();
    target.mesh.scale.set(1, 1, 1);
    target.mesh.matrixAutoUpdate = false;
    target.mesh.updateMatrix();

    target.setFileName(`${beforeName} (${labelSuffix})`);
    if (ctx.selection.getId() === target.id) ctx.selection.refresh();
    ctx.manager.requestRender();

    const targetId = target.id;
    const cmd: Command = {
      label: 'Cut',
      do: () => {
        const obj = ctx.sceneObjects.get(targetId);
        if (!obj) return;
        obj.replaceGeometry(newGeometry, payload.triangleCount);
        obj.mesh.position.set(0, 0, 0);
        obj.mesh.quaternion.identity();
        obj.mesh.scale.set(1, 1, 1);
        obj.mesh.matrixAutoUpdate = false;
        obj.mesh.updateMatrix();
        ctx.manager.requestRender();
      },
      undo: () => {
        const obj = ctx.sceneObjects.get(targetId);
        if (!obj) return;
        obj.replaceGeometry(oldGeometry, beforeTriCount);
        obj.mesh.position.copy(beforePos);
        obj.mesh.quaternion.copy(beforeQuat);
        obj.mesh.scale.copy(beforeScale);
        obj.mesh.matrixAutoUpdate = false;
        obj.mesh.updateMatrix();
        obj.setFileName(beforeName);
        ctx.selection.refresh();
        ctx.manager.requestRender();
      },
    };
    ctx.history.recordApplied(cmd);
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
    if (
      payload.normals &&
      payload.normals.length === payload.positions.length
    ) {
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

  private notify(): void {
    for (const fn of this.listeners) fn({ ...this.state });
  }

  private notice(
    message: string,
    kind: 'info' | 'warning' | 'error' | 'success',
  ): void {
    if (typeof console !== 'undefined') {
      const fn = kind === 'error' ? console.error : console.warn;
      fn('[CutTool]', message);
    }
    for (const listener of this.noticeListeners) listener({ message, kind });
  }
}

/**
 * For a slab cut (between two planes), pick which side of plane `a` to
 * keep so that plane `b`'s point lies on the kept side. This makes the slab
 * geometry the intersection of the two kept half-spaces — robust regardless
 * of the user's choice of normal direction on each plane.
 */
function pickKeepSideTowards(a: Plane, b: Plane): CutSide {
  const delta = b.point.clone().sub(a.point);
  const projected = delta.dot(a.normal);
  return projected >= 0 ? 'positive' : 'negative';
}

/** Opposite of a cut side. */
function flipSide(side: CutSide): CutSide {
  return side === 'positive' ? 'negative' : 'positive';
}
