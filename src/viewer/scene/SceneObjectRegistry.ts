import * as THREE from 'three';
import { nanoid } from 'nanoid';
import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { StageRegistry } from '../stages/StageRegistry';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import { SceneObject } from './SceneObject';

export interface SceneObjectRegistryEvents {
  added: { object: SceneObject };
  removed: { id: string; stageId: string };
  changed: { id: string };
  cleared: void;
  [key: string]: unknown;
}

/**
 * Source of truth for all loaded SceneObjects. Owns the bidirectional bridge
 * between the engine (which knows about Three.js Meshes) and React (which
 * subscribes to bus events to render the sidebar).
 *
 * In the new stage model meshes live under a single shared `worldRoot` Group
 * owned by StageRegistry. The `stageId` carried by each SceneObject is now an
 * "origin stage" — used by the sidebar to keep its per-stage tab grouping —
 * separate from membership, which is owned by Stage.members.
 */
export class SceneObjectRegistry {
  readonly bus = new EventBus<SceneObjectRegistryEvents>();
  private byId = new Map<string, SceneObject>();
  private byOriginStage = new Map<string, Set<string>>();

  constructor(
    private sceneManager: SceneManager,
    private stages: StageRegistry,
    private disposal: DisposalRegistry,
  ) {}

  /** Mutation callback consumed by SceneObject. */
  onObjectMutate = (id: string): void => {
    this.bus.emit('changed', { id });
    this.sceneManager.requestRender();
  };

  /**
   * Add an object to the world. The mesh is parented to the shared worldRoot.
   *
   * Membership:
   *  - When `memberStageIds` is provided (plan restore), the object is
   *    registered as a member of EXACTLY those stages — nothing implicit, so a
   *    faithful round-trip never re-introduces memberships the user removed.
   *  - When omitted (interactive add / import / duplicate / boolean / mirror),
   *    the object joins EVERY existing stage. New geometry should be visible in
   *    all planning stages by default; the user then narrows membership per
   *    stage in Stage Settings. (Annotations/measurements are NOT objects and
   *    stay per-stage — they are handled by the annotation layer.)
   *
   * Each new membership is seeded with the mesh's current pose so an object
   * created at a non-origin position (primitive at the scene centroid, a
   * mirror/boolean result, a duplicate placed on its source) keeps that pose in
   * every stage instead of being snapped to the world origin.
   */
  add(object: SceneObject, memberStageIds?: string[]): void {
    if (this.byId.has(object.id)) {
      console.warn(`[SceneObjectRegistry] duplicate id ${object.id}`);
      return;
    }
    this.stages.worldRoot.add(object.mesh);
    this.byId.set(object.id, object);

    let set = this.byOriginStage.get(object.stageId);
    if (!set) {
      set = new Set();
      this.byOriginStage.set(object.stageId, set);
    }
    set.add(object.id);

    let targetStageIds: string[];
    let seed: Parameters<StageRegistry['addObjectToStage']>[2];
    if (memberStageIds) {
      // Explicit membership — respect it verbatim (may be empty).
      targetStageIds = memberStageIds;
    } else {
      // Interactive create → member of all current stages, seeded with the
      // mesh's spawn pose.
      targetStageIds = this.stages.listIds();
      const m = object.mesh;
      seed = {
        position: [m.position.x, m.position.y, m.position.z],
        quaternion: [m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w],
        scale: [m.scale.x, m.scale.y, m.scale.z],
      };
    }
    for (const sid of targetStageIds) {
      this.stages.addObjectToStage(sid, object.id, seed);
    }

    // Apply only the freshly-added object so the active stage's other meshes
    // (one of which may be mid-transform under the gizmo's pivot anchor) are
    // left untouched.
    const activeId = this.stages.getActiveId();
    if (activeId) this.stages.applyStageToObject(activeId, object.id);

    this.bus.emit('added', { object });
    this.sceneManager.requestRender();
  }

  remove(id: string): void {
    const object = this.byId.get(id);
    if (!object) return;
    this.stages.worldRoot.remove(object.mesh);
    this.stages.removeObjectFromAllStages(id);
    object.dispose(this.disposal);
    this.byId.delete(id);
    this.byOriginStage.get(object.stageId)?.delete(id);
    this.bus.emit('removed', { id, stageId: object.stageId });
    this.sceneManager.requestRender();
  }

  get(id: string): SceneObject | undefined {
    return this.byId.get(id);
  }

  list(): SceneObject[] {
    return Array.from(this.byId.values());
  }

  /**
   * Objects whose origin stage is `stageId`. Used by the sidebar to group
   * objects into their "home" tab, independent of cross-stage membership.
   */
  listByStage(stageId: string): SceneObject[] {
    const ids = this.byOriginStage.get(stageId);
    if (!ids) return [];
    const out: SceneObject[] = [];
    for (const id of ids) {
      const obj = this.byId.get(id);
      if (obj) out.push(obj);
    }
    return out;
  }

  /** Members of a given stage — i.e. what is configured to appear in it. */
  listMembersOfStage(stageId: string): SceneObject[] {
    const stage = this.stages.getStage(stageId);
    if (!stage) return [];
    const out: SceneObject[] = [];
    for (const m of stage.listMembers()) {
      const obj = this.byId.get(m.objectId);
      if (obj) out.push(obj);
    }
    return out;
  }

  listByCollection(stageId: string, collectionId: string): SceneObject[] {
    return this.listByStage(stageId).filter(
      (o) => o.collectionId === collectionId,
    );
  }

  countByStage(stageId: string): number {
    return this.byOriginStage.get(stageId)?.size ?? 0;
  }

  /**
   * Duplicate an existing scene object with a cloned, independent geometry +
   * material. The copy is placed at the source's CURRENT pose and (per the
   * new-object rule) joins every stage seeded with that pose, so it lands on
   * top of the source and is visible across all planning stages until the user
   * narrows its membership in Stage Settings.
   */
  duplicate(srcId: string): SceneObject | null {
    const src = this.byId.get(srcId);
    if (!src) return null;

    const newGeom = src.mesh.geometry.clone();
    if (typeof newGeom.computeBoundsTree === 'function') {
      try {
        newGeom.computeBoundsTree();
      } catch {
        /* noop */
      }
    }
    const newMat = src.mesh.material.clone() as THREE.MeshStandardMaterial;
    const newMesh = new THREE.Mesh(newGeom, newMat);
    newMesh.position.copy(src.mesh.position);
    newMesh.quaternion.copy(src.mesh.quaternion);
    newMesh.scale.copy(src.mesh.scale);
    newMesh.matrixAutoUpdate = src.mesh.matrixAutoUpdate;
    newMesh.updateMatrix();

    this.disposal.track(newGeom);
    this.disposal.track(newMat);

    const newObj = new SceneObject({
      id: nanoid(10),
      fileName: `${src.fileName} (copy)`,
      ext: src.ext,
      mesh: newMesh,
      stageId: src.stageId,
      collectionId: src.collectionId,
      triangleCount: src.triangleCount,
      initialColor: src.color,
      initialPreset: src.preset,
      onMutate: this.onObjectMutate,
      source: 'derived',
    });

    // Default add() seeds the source's current pose into every stage's new
    // member, so the duplicate appears on top of the source.
    this.add(newObj);

    return newObj;
  }

  /** Snapshot the live mesh transform into the active stage's member entry. */
  captureToActiveStage(id: string): void {
    const obj = this.byId.get(id);
    if (!obj) return;
    const activeId = this.stages.getActiveId();
    if (!activeId) return;
    this.stages.captureTransform(activeId, id, obj.mesh);
  }

  /** Bounding box of the mesh in world space (after stage transform applied). */
  getMeshBoundingBox(id: string, target = new THREE.Box3()): THREE.Box3 {
    const obj = this.byId.get(id);
    target.makeEmpty();
    if (!obj) return target;
    return target.setFromObject(obj.mesh, true);
  }

  clear(): void {
    for (const id of Array.from(this.byId.keys())) this.remove(id);
    this.bus.emit('cleared', undefined);
  }

  dispose(): void {
    this.clear();
    this.bus.clear();
  }
}
