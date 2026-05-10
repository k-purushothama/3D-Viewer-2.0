import type { StageMember } from './StageMember';
import { createDefaultMember } from './StageMember';

export interface StageInit {
  id: string;
  label: string;
  protected?: boolean;
}

/**
 * A Stage is a pure-data configuration: a list of which SceneObjects are
 * visible at this stage, and what transform they hold. The actual meshes live
 * in the shared `worldRoot`; switching the active stage applies this config
 * to the live meshes.
 *
 * `protected` marks the built-in Pre-Op / Post-Op stages that cannot be
 * deleted from the UI.
 */
export class Stage {
  readonly id: string;
  label: string;
  readonly protected: boolean;
  private members: Map<string, StageMember> = new Map();

  constructor(init: StageInit) {
    this.id = init.id;
    this.label = init.label;
    this.protected = init.protected ?? false;
  }

  hasMember(objectId: string): boolean {
    return this.members.has(objectId);
  }

  getMember(objectId: string): StageMember | undefined {
    return this.members.get(objectId);
  }

  /**
   * Adds membership if absent. Returns the (existing or new) member.
   * If `seed` is provided, it overrides defaults — useful for cloning a member
   * from another stage (e.g. boolean result inheriting operand transforms).
   */
  addMember(objectId: string, seed?: Partial<Omit<StageMember, 'objectId'>>): StageMember {
    const existing = this.members.get(objectId);
    if (existing) return existing;
    const member: StageMember = {
      ...createDefaultMember(objectId),
      ...seed,
      objectId,
    };
    this.members.set(objectId, member);
    return member;
  }

  removeMember(objectId: string): void {
    this.members.delete(objectId);
  }

  /** Patch one or more fields of an existing member. No-op if absent. */
  updateMember(
    objectId: string,
    patch: Partial<Omit<StageMember, 'objectId'>>,
  ): void {
    const cur = this.members.get(objectId);
    if (!cur) return;
    if (patch.visible !== undefined) cur.visible = patch.visible;
    if (patch.position) cur.position = [...patch.position];
    if (patch.quaternion) cur.quaternion = [...patch.quaternion] as [number, number, number, number];
    if (patch.scale) cur.scale = [...patch.scale];
  }

  listMembers(): StageMember[] {
    return Array.from(this.members.values());
  }

  memberCount(): number {
    return this.members.size;
  }

  /** Plain JSON snapshot — useful for cloning, persistence, or undo. */
  serialize(): { id: string; label: string; protected: boolean; members: StageMember[] } {
    return {
      id: this.id,
      label: this.label,
      protected: this.protected,
      members: this.listMembers().map((m) => ({
        objectId: m.objectId,
        visible: m.visible,
        position: [...m.position] as [number, number, number],
        quaternion: [...m.quaternion] as [number, number, number, number],
        scale: [...m.scale] as [number, number, number],
      })),
    };
  }
}
