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
  /**
   * Transient per-stage "show this non-member" set. Tracks objects the user
   * has flipped visible from the sidebar Eye toggle even though they aren't
   * a saved member of the stage. Never persisted to Stage data.
   */
  private nonMemberPeek: Map<string, Set<string>> = new Map();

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
    this.nonMemberPeek.delete(id);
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
   * the pool but are not part of this stage's view. A non-member can be made
   * transiently visible via {@link setNonMemberPeek}; that peek state is
   * tracked per-stage and never touches the saved stage config.
   */
  applyStage(id: string): void {
    const stage = this.stages.get(id);
    if (!stage || !this.sceneObjects) return;
    const peek = this.nonMemberPeek.get(id);
    for (const obj of this.sceneObjects.list()) {
      const member = stage.getMember(obj.id);
      if (!member) {
        // Non-member: hidden unless explicitly peeked from the sidebar. No
        // transform write — keep the mesh wherever it was last placed.
        obj.mesh.visible = peek?.has(obj.id) === true && obj.visible;
        continue;
      }
      if (!member.visible) {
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
    // Clear any stale peek state when an object leaves a stage's membership —
    // a re-add will start fresh, and a non-member that's never peeked stays
    // hidden by default per the Stage Settings save.
    this.nonMemberPeek.get(stageId)?.delete(objectId);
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
    for (const set of this.nonMemberPeek.values()) set.delete(objectId);
    if (touched && this.activeId) this.applyStage(this.activeId);
  }

  // -- Non-member peek (transient sidebar Eye toggle) ---------------------

  /** Is this object currently flipped visible as a non-member of the stage? */
  isNonMemberPeeked(stageId: string, objectId: string): boolean {
    return this.nonMemberPeek.get(stageId)?.has(objectId) ?? false;
  }

  /**
   * Flip a non-member's transient visibility on/off for one stage. The peek
   * set is per-stage and ephemeral — it does NOT affect Stage.members, so
   * persisted stage configuration is untouched. A no-op for objects that are
   * actual members; use {@link setMemberVisible} for those.
   */
  setNonMemberPeek(stageId: string, objectId: string, visible: boolean): void {
    const stage = this.stages.get(stageId);
    if (!stage || stage.hasMember(objectId)) return;
    let set = this.nonMemberPeek.get(stageId);
    if (visible) {
      if (!set) {
        set = new Set();
        this.nonMemberPeek.set(stageId, set);
      }
      set.add(objectId);
    } else {
      set?.delete(objectId);
    }
    if (this.activeId === stageId) this.applyStage(stageId);
    this.bus.emit('stageMembersChanged', { stageId });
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
