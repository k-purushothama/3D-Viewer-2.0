/**
 * A StageMember describes how one SceneObject participates in a single Stage:
 * whether it's visible, and what transform to apply. Stages are configurations
 * over a shared object pool — they no longer own meshes via a parent Group.
 */
export interface StageMember {
  objectId: string;
  visible: boolean;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
}

export function createDefaultMember(objectId: string): StageMember {
  return {
    objectId,
    visible: true,
    position: [0, 0, 0],
    quaternion: [0, 0, 0, 1],
    scale: [1, 1, 1],
  };
}
