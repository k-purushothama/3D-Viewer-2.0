import * as THREE from 'three';

export function easeInOutCubic(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const _aVec = new THREE.Vector3();
const _bVec = new THREE.Vector3();
const _aQuat = new THREE.Quaternion();
const _bQuat = new THREE.Quaternion();

export function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  _aVec.fromArray(a);
  _bVec.fromArray(b);
  out.copy(_aVec).lerp(_bVec, t);
  return out;
}

export function slerpQuat(
  a: [number, number, number, number],
  b: [number, number, number, number],
  t: number,
  out: THREE.Quaternion,
): THREE.Quaternion {
  _aQuat.fromArray(a);
  _bQuat.fromArray(b);
  out.copy(_aQuat).slerp(_bQuat, t);
  return out;
}

export function vec3FromObject3D(obj: THREE.Object3D, which: 'position' | 'scale'): [number, number, number] {
  const v = which === 'position' ? obj.position : obj.scale;
  return [v.x, v.y, v.z];
}

export function quatFromObject3D(obj: THREE.Object3D): [number, number, number, number] {
  const q = obj.quaternion;
  return [q.x, q.y, q.z, q.w];
}
