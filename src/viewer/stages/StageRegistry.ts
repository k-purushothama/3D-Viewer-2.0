import * as THREE from 'three';
import { Stage } from './Stage';
import type { StageInit } from './Stage';
import type { StageMember } from './StageMember';
import type { EventBus } from '../core/EventBus';
import type { ViewerEvents } from '../core/types';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';

/**
 * StageRegistry replaces the old StageController. The conceptual change:
 *
 *   Before: each SceneObject lives under one stage's THREE.Group; switching
 *   stages toggled `stage.root.visible`.
 *
 *   After: all SceneObjects live in a single shared `worldRoot` on the scene.
 *   A Stage is now a configuration — a list of StageMember entries (objectId,
 *   visible, position, quaternion, scale). Switching the active stage reads
 *   each member and writes its transform + visibility onto the live mesh.
 *
 * The registry doesn't own meshes. It just owns Stage data and the worldRoot
 * group, and reaches into SceneObjectRegistry to resolve an objectId → mesh.
 */
export class StageRegistry {
  readonly worldRoot: THREE.Group;
  private stages: Map<string, Stage> = new Map();
  private order: string[] = [];
  private activeId: string | null = null;
  private sceneObjects: SceneObjectRegistry | null = null;

  constructor(
    private scene: THREE.Scene,
    private bus: EventBus<ViewerEvents>,
  ) {
    this.worldRoot = new THREE.Group();
    this.worldRoot.name = 'WorldRoot';
    this.scene.add(this.worldRoot);
  }

  /** Wired by SceneManager after both registries exist. */
  attachSceneObjects(registry: SceneObjectRegistry): void {
    this.sceneObjects = registry;
  }

  // -- CRUD ----------------------------------------------------------------

  createStage(init: StageInit): Stage {
    if (this.stages.has(init.id)) {
      throw new Error(`Stage "${init.id}" already exists`);
    }
    const stage = new Stage(init);
    this.stages.set(init.id, stage);
    this.order.push(init.id);
    this.bus.emit('stagesChanged', undefined);
    return stage;
  }

  renameStage(id: string, label: string): void {
    const stage = this.stages.get(id);
    if (!stage) return;
    const trimmed = label.trim();
    if (!trimmed || trimmed === stage.label) return;
    stage.label = trimmed;
    this.bus.emit('stagesChanged', undefined);
  }

  removeStage(id: string): boolean {
    const stage = this.stages.get(id);
    if (!stage) return false;
    if (stage.protected) return false;
    this.stages.delete(id);
    this.order = this.order.filter((sid) => sid !== id);
    if (this.activeId === id) {
      const fallback = this.order[0] ?? null;
      this.activeId = null;
      if (fallback) this.setActive(fallback);
    }
    this.bus.emit('stagesChanged', undefined);
    return true;
  }

  /** Move stage at `fromIndex` to `toIndex` in display order. */
  reorder(fromIndex: number, toIndex: number): void {
    if (
      fromIndex < 0 ||
      fromIndex >= this.order.length ||
      toIndex < 0 ||
      toIndex >= this.order.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const next = this.order.slice();
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    next.splice(toIndex, 0, moved);
    this.order = next;
    this.bus.emit('stagesChanged', undefined);
  }

  // -- Lookup --------------------------------------------------------------

  getStage(id: string): Stage | undefined {
    return this.stages.get(id);
  }

  list(): Stage[] {
    return this.order
      .map((id) => this.stages.get(id))
      .filter((s): s is Stage => !!s);
  }

  listIds(): string[] {
    return this.order.slice();
  }

  getActiveId(): string | null {
    return this.activeId;
  }

  getActive(): Stage | null {
    return this.activeId ? this.stages.get(this.activeId) ?? null : null;
  }

  // -- Active-stage application -------------------------------------------

  setActive(id: string): void {
    if (!this.stages.has(id)) {
      throw new Error(`Stage "${id}" not found`);
    }
    if (this.activeId === id) return;
    const previous = this.activeId;
    this.activeId = id;
    this.applyStage(id);
    this.bus.emit('stageChange', { previous, current: id });
  }

  /**
   * Push the active stage's member configuration onto the live meshes.
   * Objects that have no member entry on this stage are hidden — they exist in
   * the pool but are not part of this stage's view.
   */
  applyStage(id: string): void {
    const stage = this.stages.get(id);
    if (!stage || !this.sceneObjects) return;
    for (const obj of this.sceneObjects.list()) {
      const member = stage.getMember(obj.id);
      if (!member || !member.visible) {
        obj.mesh.visible = false;
        continue;
      }
      // Skip transform writes if the user has explicitly hidden this object
      // via the sidebar — keeping the mesh hidden but with stable transform.
      if (!obj.visible) {
        obj.mesh.visible = false;
      } else {
        obj.mesh.visible = true;
      }
      obj.mesh.position.fromArray(member.position);
      obj.mesh.quaternion.fromArray(member.quaternion);
      obj.mesh.scale.fromArray(member.scale);
      obj.mesh.updateMatrixWorld(true);
    }
  }

  // -- Membership helpers --------------------------------------------------

  /**
   * Add an object to a stage with a default-identity member. Returns the
   * (existing or new) member. If the stage is the active stage, applies the
   * config so the mesh shows up immediately.
   */
  addObjectToStage(
    stageId: string,
    objectId: string,
    seed?: Partial<Omit<StageMember, 'objectId'>>,
  ): StageMember | null {
    const stage = this.stages.get(stageId);
    if (!stage) return null;
    const member = stage.addMember(objectId, seed);
    if (this.activeId === stageId) this.applyStage(stageId);
    this.bus.emit('stageMembersChanged', { stageId });
    return member;
  }

  removeObjectFromStage(stageId: string, objectId: string): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    if (!stage.hasMember(objectId)) return;
    stage.removeMember(objectId);
    if (this.activeId === stageId) this.applyStage(stageId);
    this.bus.emit('stageMembersChanged', { stageId });
  }

  /** When an object is deleted from the world, scrub it from every stage. */
  removeObjectFromAllStages(objectId: string): void {
    let touched = false;
    for (const stage of this.stages.values()) {
      if (stage.hasMember(objectId)) {
        stage.removeMember(objectId);
        this.bus.emit('stageMembersChanged', { stageId: stage.id });
        touched = true;
      }
    }
    if (touched && this.activeId) this.applyStage(this.activeId);
  }

  setMemberVisible(stageId: string, objectId: string, visible: boolean): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    if (!stage.hasMember(objectId)) {
      stage.addMember(objectId, { visible });
    } else {
      stage.updateMember(objectId, { visible });
    }
    if (this.activeId === stageId) this.applyStage(stageId);
    this.bus.emit('stageMembersChanged', { stageId });
  }

  /**
   * Write transform back from a live mesh into a member of the given stage.
   * Used by TransformTool after a gizmo drag finishes — the mesh has already
   * been moved by TransformControls; this captures the new pose into the
   * active stage's member.
   */
  captureTransform(stageId: string, objectId: string, mesh: THREE.Object3D): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    const member = stage.hasMember(objectId)
      ? stage.getMember(objectId)!
      : stage.addMember(objectId);
    member.position = [mesh.position.x, mesh.position.y, mesh.position.z];
    member.quaternion = [
      mesh.quaternion.x,
      mesh.quaternion.y,
      mesh.quaternion.z,
      mesh.quaternion.w,
    ];
    member.scale = [mesh.scale.x, mesh.scale.y, mesh.scale.z];
    this.bus.emit('stageMembersChanged', { stageId });
  }

  /** Snapshot the current pose of a mesh as the new identity for a stage member. */
  resetMember(stageId: string, objectId: string): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    if (!stage.hasMember(objectId)) return;
    stage.updateMember(objectId, {
      position: [0, 0, 0],
      quaternion: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    if (this.activeId === stageId) this.applyStage(stageId);
    this.bus.emit('stageMembersChanged', { stageId });
  }

  // -- Inspection ----------------------------------------------------------

  /** Bounding box of all visible meshes in the active stage. */
  getActiveBoundingBox(target = new THREE.Box3()): THREE.Box3 {
    target.makeEmpty();
    if (!this.sceneObjects || !this.activeId) return target;
    const stage = this.stages.get(this.activeId);
    if (!stage) return target;
    const _box = new THREE.Box3();
    for (const obj of this.sceneObjects.list()) {
      const member = stage.getMember(obj.id);
      if (!member || !member.visible || !obj.visible) continue;
      _box.setFromObject(obj.mesh, true);
      if (!_box.isEmpty()) target.union(_box);
    }
    return target;
  }

  dispose(): void {
    this.scene.remove(this.worldRoot);
    this.stages.clear();
    this.order = [];
    this.activeId = null;
  }
}
