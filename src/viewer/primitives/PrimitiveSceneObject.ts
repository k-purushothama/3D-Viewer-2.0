import * as THREE from 'three';
import { SceneObject, type SceneObjectInit } from '../scene/SceneObject';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import {
  type PrimitiveParams,
  clampPrimitiveParams,
} from './PrimitiveKind';
import { buildPrimitiveGeometry, triangleCountFor } from './PrimitiveDefs';

export interface PrimitiveSceneObjectInit
  extends Omit<SceneObjectInit, 'mesh' | 'triangleCount' | 'ext' | 'source'> {
  params: PrimitiveParams;
  /** Disposal registry — needed because regenerate() builds new geometry. */
  disposal: DisposalRegistry;
  /** Mesh built externally so material setup matches the loaders pipeline. */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  triangleCount: number;
}

/**
 * SceneObject specialization for parametric primitives. Holds the live param
 * spec and exposes regenerate() to rebuild geometry on edit.
 */
export class PrimitiveSceneObject extends SceneObject {
  private _params: PrimitiveParams;
  private disposal: DisposalRegistry;

  constructor(init: PrimitiveSceneObjectInit) {
    // Use the kind as a fake "ext" so the existing badge UI renders something.
    super({
      id: init.id,
      fileName: init.fileName,
      ext: 'stl', // placeholder — UI uses .source / .params.kind for primitives
      mesh: init.mesh,
      stageId: init.stageId,
      collectionId: init.collectionId,
      triangleCount: init.triangleCount,
      initialColor: init.initialColor,
      initialPreset: init.initialPreset,
      onMutate: init.onMutate,
      source: 'primitive',
    });
    this._params = init.params;
    this.disposal = init.disposal;
  }

  get params(): PrimitiveParams {
    return this._params;
  }

  /**
   * Re-tessellate geometry from current params. Preserves transform, material
   * properties, and BVH (rebuilt). Old geometry is disposed.
   */
  regenerate(nextParams?: Partial<PrimitiveParams>): void {
    if (nextParams) {
      this._params = clampPrimitiveParams(this._params, nextParams);
    }
    const newGeom = this.disposal.track(buildPrimitiveGeometry(this._params));
    if (typeof newGeom.computeBoundsTree === 'function') {
      try {
        newGeom.computeBoundsTree();
      } catch {
        /* noop */
      }
    }
    const oldGeom = this.replaceGeometry(newGeom, triangleCountFor(newGeom));
    // Dispose the previous geometry — primitives don't keep history.
    if (typeof oldGeom.disposeBoundsTree === 'function') {
      try {
        oldGeom.disposeBoundsTree();
      } catch {
        /* noop */
      }
    }
    oldGeom.dispose();
  }

  /** Snapshot of current params — used for undo/redo of EditPrimitiveCommand. */
  snapshotParams(): PrimitiveParams {
    return { ...this._params } as PrimitiveParams;
  }
}
