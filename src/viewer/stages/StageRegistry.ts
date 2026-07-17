import * as THREE from 'three';
import { Stage } from './Stage';
import type { StageInit } from './Stage';
import type { StageMember } from './StageMember';
import type { EventBus } from '../core/EventBus';
import type { ViewerEvents } from '../core/types';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import type { SceneObject } from '../scene/SceneObject';

/** Built-in protected stage ids. Post-Op is seeded from Pre-Op once. */
const PRE_OP_ID = 'preOp';
const POST_OP_ID = 'postOp';

// Scratch objects reused by writeMemberPose to avoid per-frame allocation.
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _target = new THREE.Matrix4();
const _parentInv = new THREE.Matrix4();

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
   * Transient, session-only visibility overlay driven by the Objects-list Eye
   * toggle: `stageId -> (objectId -> forced visible?)`. An entry overrides what
   * the stage configuration would otherwise show, for BOTH members (hide one
   * for a quick look) and non-members (show one transiently). It is NEVER
   * written to Stage data and NEVER serialized into a saved case — visibility
   * in a saved plan always derives from the per-stage membership config. The
   * overlay is cleared on case load and whenever an object's membership in a
   * stage is explicitly changed via Stage Settings.
   */
  private sessionVisibility: Map<string, Map<string, boolean>> = new Map();

  /**
   * Pre-Op ↔ Post-Op are kept as the same scenario: any change to one
   * (membership, per-object pose, or member visibility) is mirrored onto the
   * other so the two protected stages stay identical, in BOTH directions.
   * Custom (intra-op) stages are independent and never participate.
   *
   * `mirroring` guards against the recursive mirror call echoing back.
   * `syncSuppressed` disables mirroring entirely during bulk operations such
   * as plan load, where each stage's membership must be restored verbatim.
   */
  private mirroring = false;
  private syncSuppressed = false;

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
    this.sessionVisibility.delete(id);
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

  // -- Pre-Op ↔ Post-Op sync ----------------------------------------------

  /** The paired protected stage to keep in sync, or null for any other stage. */
  private syncPartner(stageId: string): string | null {
    if (stageId === PRE_OP_ID) return POST_OP_ID;
    if (stageId === POST_OP_ID) return PRE_OP_ID;
    return null;
  }

  /** True when a membership/transform/visibility change on `stageId` should be
   *  mirrored onto its paired stage right now. */
  private shouldMirror(stageId: string): boolean {
    return !this.mirroring && !this.syncSuppressed && this.syncPartner(stageId) !== null;
  }

  /** Run `fn` as a mirrored edit on the paired stage without echoing back. */
  private mirror(fn: () => void): void {
    this.mirroring = true;
    try {
      fn();
    } finally {
      this.mirroring = false;
    }
  }

  /**
   * Suppress Pre-Op ↔ Post-Op mirroring for the duration of a bulk operation
   * (e.g. plan load), where every stage's membership must be restored exactly
   * as saved rather than forced equal.
   */
  setSyncSuppressed(suppressed: boolean): void {
    this.syncSuppressed = suppressed;
  }

  /**
   * Push the active stage's member configuration onto the live meshes.
   * Objects that have no member entry on this stage are hidden — they exist in
   * the pool but are not part of this stage's view. A non-member can be made
   * transiently visible via {@link setObjectSessionVisibility}; that overlay is
   * tracked per-stage and never touches the saved stage config.
   */
  applyStage(id: string): void {
    const stage = this.stages.get(id);
    if (!stage || !this.sceneObjects) return;
    for (const obj of this.sceneObjects.list()) {
      this.applyStageMemberToMesh(stage, obj);
    }
  }

  /**
   * Apply a single object's configuration for a stage without disturbing any
   * other object. Used when adding/toggling one object so we never rewrite the
   * poses of unrelated meshes (which previously corrupted an object that was
   * mid-transform under the TransformTool's pivot anchor).
   */
  applyStageToObject(stageId: string, objectId: string): void {
    const stage = this.stages.get(stageId);
    if (!stage || !this.sceneObjects) return;
    const obj = this.sceneObjects.get(objectId);
    if (!obj) return;
    this.applyStageMemberToMesh(stage, obj);
  }

  /**
   * Drive one mesh's visibility + pose from a stage's saved configuration,
   * overlaid by the transient session-visibility toggle.
   *
   * Visibility precedence:
   *   1. Stage config base: members (with member.visible) show; non-members hide.
   *   2. Session overlay (Objects-list Eye): forces show/hide for this stage
   *      only, never persisted.
   *   3. Global collection hide (`obj.visible`): an explicit hard hide from the
   *      Collections feature still wins.
   * Pose is written for members regardless of visibility so it stays stable
   * when toggled or when returning to the stage.
   */
  private applyStageMemberToMesh(stage: Stage, obj: SceneObject): void {
    const member = stage.getMember(obj.id);
    const override = this.sessionVisibility.get(stage.id)?.get(obj.id);
    const base = member ? member.visible : false;
    const wanted = override !== undefined ? override : base;
    obj.mesh.visible = wanted && obj.visible;
    if (member) this.writeMemberPose(obj.mesh, member);
  }

  /**
   * Write a member's pose onto a live mesh.
   *
   * Member TRS are expressed in worldRoot-local space (that's what
   * {@link captureTransform} records). Normally a SceneObject's mesh is a
   * direct child of `worldRoot`, so we can assign the TRS straight onto the
   * mesh's local transform. But the TransformTool transiently reparents the
   * selected mesh under a pivot-anchor Group while its gizmo is attached; in
   * that case assigning worldRoot-local TRS as the mesh's *local* transform
   * would double-apply the anchor's offset and fling the object far out of
   * view (it stays in the registry — hence "disappears but still listed").
   *
   * To stay correct for ANY parent, when the mesh isn't a direct child of
   * worldRoot we build the desired WORLD matrix and convert it into the
   * mesh's actual parent space before decomposing.
   *
   * `updateMatrix()` is called explicitly so meshes with
   * `matrixAutoUpdate = false` (primitives, baked transforms) actually pick
   * up the new pose rather than rendering from a stale local matrix.
   */
  private writeMemberPose(mesh: THREE.Object3D, member: StageMember): void {
    const parent = mesh.parent;
    if (!parent || parent === this.worldRoot) {
      // Fast path: direct child of worldRoot (the common case).
      mesh.position.fromArray(member.position);
      mesh.quaternion.fromArray(member.quaternion);
      mesh.scale.fromArray(member.scale);
    } else {
      // Slow path: mesh sits under an intermediate parent (e.g. the
      // TransformTool pivot anchor). Compose the worldRoot-space target, then
      // re-express it in the parent's local space so the WORLD pose matches.
      this.worldRoot.updateMatrixWorld(true);
      parent.updateMatrixWorld(true);
      _pos.fromArray(member.position);
      _quat.fromArray(member.quaternion);
      _scale.fromArray(member.scale);
      _target.compose(_pos, _quat, _scale);
      _target.premultiply(this.worldRoot.matrixWorld); // → world space
      _parentInv.copy(parent.matrixWorld).invert();
      _target.premultiply(_parentInv); // → parent-local space
      _target.decompose(mesh.position, mesh.quaternion, mesh.scale);
    }
    mesh.updateMatrix();
    mesh.updateMatrixWorld(true);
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
    // Explicit membership change resets any transient session override so the
    // saved configuration is what shows.
    this.sessionVisibility.get(stageId)?.delete(objectId);
    // Apply only this object so we don't rewrite poses of other meshes (one of
    // which may be mid-transform under the TransformTool pivot anchor).
    if (this.activeId === stageId) this.applyStageToObject(stageId, objectId);
    this.bus.emit('stageMembersChanged', { stageId });
    // Mirror membership onto the paired stage with the same pose/visibility.
    if (this.shouldMirror(stageId)) {
      this.mirror(() =>
        this.addObjectToStage(this.syncPartner(stageId)!, objectId, {
          visible: member.visible,
          position: [...member.position] as [number, number, number],
          quaternion: [...member.quaternion] as [number, number, number, number],
          scale: [...member.scale] as [number, number, number],
        }),
      );
    }
    return member;
  }

  removeObjectFromStage(stageId: string, objectId: string): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    if (!stage.hasMember(objectId)) return;
    stage.removeMember(objectId);
    // Explicit membership change clears any stale session override.
    this.sessionVisibility.get(stageId)?.delete(objectId);
    if (this.activeId === stageId) this.applyStageToObject(stageId, objectId);
    this.bus.emit('stageMembersChanged', { stageId });
    if (this.shouldMirror(stageId)) {
      this.mirror(() =>
        this.removeObjectFromStage(this.syncPartner(stageId)!, objectId),
      );
    }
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
    for (const map of this.sessionVisibility.values()) map.delete(objectId);
    if (touched && this.activeId) this.applyStage(this.activeId);
  }

  // -- Transient session visibility (Objects-list Eye toggle) -------------

  /**
   * Effective visibility of an object in a stage as the Eye icon should show
   * it: the session override if one is set, otherwise the stage's saved config
   * (member.visible for members, hidden for non-members).
   */
  isObjectVisibleInStage(stageId: string, objectId: string): boolean {
    const override = this.sessionVisibility.get(stageId)?.get(objectId);
    if (override !== undefined) return override;
    const member = this.stages.get(stageId)?.getMember(objectId);
    return member ? member.visible : false;
  }

  /**
   * Transient, session-only show/hide from the Objects list. Records an
   * override for this (stage, object) WITHOUT touching the saved Stage config,
   * so it is never written into a saved case. Works for members (quick hide)
   * and non-members (transient show) alike.
   */
  setObjectSessionVisibility(stageId: string, objectId: string, visible: boolean): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    let map = this.sessionVisibility.get(stageId);
    if (!map) {
      map = new Map();
      this.sessionVisibility.set(stageId, map);
    }
    map.set(objectId, visible);
    if (this.activeId === stageId) this.applyStageToObject(stageId, objectId);
    this.bus.emit('stageMembersChanged', { stageId });
  }

  /** Drop all transient overrides — e.g. when a new case is loaded. */
  clearSessionVisibility(): void {
    this.sessionVisibility.clear();
  }

  setMemberVisible(stageId: string, objectId: string, visible: boolean): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    if (!stage.hasMember(objectId)) {
      stage.addMember(objectId, { visible });
    } else {
      stage.updateMember(objectId, { visible });
    }
    if (this.activeId === stageId) this.applyStageToObject(stageId, objectId);
    this.bus.emit('stageMembersChanged', { stageId });
    if (this.shouldMirror(stageId)) {
      this.mirror(() =>
        this.setMemberVisible(this.syncPartner(stageId)!, objectId, visible),
      );
    }
  }

  /**
   * Write transform back from a live mesh into a member of the given stage.
   * Used by TransformTool after a gizmo drag finishes — the mesh has already
   * been moved by TransformControls; this captures the new pose into the
   * active stage's member.
   *
   * No-op if the object is NOT already a member of the stage: transforming a
   * transiently-peeked non-member must never silently enlist it into the
   * stage's saved configuration (that surfaced as "objects appear in stages I
   * didn't configure" after moving them).
   */
  captureTransform(stageId: string, objectId: string, mesh: THREE.Object3D): void {
    const stage = this.stages.get(stageId);
    if (!stage) return;
    const member = stage.getMember(objectId);
    if (!member) return;
    member.position = [mesh.position.x, mesh.position.y, mesh.position.z];
    member.quaternion = [
      mesh.quaternion.x,
      mesh.quaternion.y,
      mesh.quaternion.z,
      mesh.quaternion.w,
    ];
    member.scale = [mesh.scale.x, mesh.scale.y, mesh.scale.z];
    this.bus.emit('stageMembersChanged', { stageId });
    // Mirror the pose onto the paired stage so Pre-Op ↔ Post-Op stay in sync.
    if (this.shouldMirror(stageId)) {
      const partnerId = this.syncPartner(stageId)!;
      const partner = this.stages.get(partnerId);
      const partnerMember = partner?.getMember(objectId);
      if (partner && partnerMember) {
        this.mirror(() => {
          partner.updateMember(objectId, {
            position: [...member.position] as [number, number, number],
            quaternion: [...member.quaternion] as [number, number, number, number],
            scale: [...member.scale] as [number, number, number],
          });
        });
        if (this.activeId === partnerId) this.applyStageToObject(partnerId, objectId);
        this.bus.emit('stageMembersChanged', { stageId: partnerId });
      }
    }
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
    if (this.activeId === stageId) this.applyStageToObject(stageId, objectId);
    this.bus.emit('stageMembersChanged', { stageId });
    if (this.shouldMirror(stageId)) {
      this.mirror(() => this.resetMember(this.syncPartner(stageId)!, objectId));
    }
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
      // Fit to whatever is actually shown in the active stage (config overlaid
      // by the session toggle and the global collection hide).
      const shown =
        this.isObjectVisibleInStage(stage.id, obj.id) && obj.visible;
      if (!shown) continue;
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
