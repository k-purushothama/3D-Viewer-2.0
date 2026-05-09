import * as THREE from 'three';
import type { Tool, ToolContext, ToolId } from './Tool';
import type { CSGService } from '../csg/CSGService';
import { geometryToPayload } from '../csg/CSGService';
import type { Plane } from '../geometry/Plane';
import type { SceneObject } from '../scene/SceneObject';
import { boxDiagonal } from '../geometry/planeMath';
import type { Command } from '../history/UndoStack';

export type CutSide = 'positive' | 'negative';

export interface CutToolState {
  /** Mesh being cut (A). */
  targetId: string | null;
  /** Plane id used as the cut plane. */
  planeId: string | null;
  /** Which side of the plane to KEEP. The opposite side is discarded. */
  side: CutSide;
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
    planeId: null,
    side: 'positive',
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
      planeId: ctx.planes.getSelectedId(),
      side: 'positive',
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
      if (this.state.planeId === e.id) {
        this.state.planeId = null;
        this.notify();
      }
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
      planeId: null,
      side: 'positive',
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
    return !!(this.state.targetId && this.state.planeId);
  }

  /** Run the cut and replace the target mesh's geometry. */
  async apply(): Promise<boolean> {
    if (!this.canApply() || this.state.computing) return false;
    const target = this.ctx.sceneObjects.get(this.state.targetId!);
    const plane = this.ctx.planes.get(this.state.planeId!);
    const stage = this.ctx.stages.getActive();
    if (!target || !plane || !stage) return false;

    this.state.computing = true;
    this.notify();

    let halfSpaceMesh: THREE.Mesh | null = null;
    try {
      halfSpaceMesh = this.buildHalfSpace(stage.getBoundingBox(), plane);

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

      this.commitReplaceA(target, result.payload, plane);
      this.notice(`Cut applied to "${target.fileName}".`, 'success');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.notice(`Cut failed: ${message}`, 'error');
      return false;
    } finally {
      // Always clean up the temp half-space geometry.
      if (halfSpaceMesh) {
        halfSpaceMesh.geometry.dispose();
        if (halfSpaceMesh.material instanceof THREE.Material) {
          halfSpaceMesh.material.dispose();
        }
      }
      this.state.computing = false;
      this.notify();
    }
  }

  // ---- Internals ----

  /**
   * Build a giant axis-aligned-ish box covering the half-space we want to
   * subtract from the target. The discarded direction is `+normal` for
   * "keep -n" mode and `-normal` for "keep +n" mode (we subtract the
   * opposite of the kept side).
   */
  private buildHalfSpace(
    stageBox: THREE.Box3,
    plane: Plane,
  ): THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> {
    const diag = boxDiagonal(stageBox);
    const size = Math.max(diag * 3, 100);

    // The kept side keeps `(x - p) · n` of one sign; the box covers the
    // opposite side starting at the plane.
    const discardDir =
      this.state.side === 'positive'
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
    plane: Plane,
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

    target.setFileName(`${beforeName} (cut · ${plane.label})`);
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
