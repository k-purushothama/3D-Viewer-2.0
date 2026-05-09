import * as THREE from 'three';

const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _binormal = new THREE.Vector3();
const _x = new THREE.Vector3();

/**
 * Sample points along the arc swept from u toward v, around vertex V, with
 * the given radius. Returns 33 points (32 segments).
 *
 * Robust against degenerate cases (collinear or near-180°): falls back to
 * `cameraUp` to define the arc plane so we never produce NaNs.
 */
export function sampleAngleArc(
  vertex: THREE.Vector3,
  pointA: THREE.Vector3,
  pointB: THREE.Vector3,
  radius: number,
  segments: number = 32,
  cameraUp: THREE.Vector3 = new THREE.Vector3(0, 1, 0),
): THREE.Vector3[] {
  _u.subVectors(pointA, vertex).normalize();
  _v.subVectors(pointB, vertex).normalize();

  if (_u.lengthSq() < 1e-8 || _v.lengthSq() < 1e-8) {
    return [];
  }

  // Plane normal — falls back to cameraUp if degenerate.
  _binormal.crossVectors(_u, _v);
  if (_binormal.lengthSq() < 1e-6) {
    _binormal.copy(cameraUp);
    if (Math.abs(_u.dot(_binormal)) > 0.99) {
      _binormal.set(1, 0, 0);
    }
  }
  _binormal.normalize();

  // Build orthonormal basis in the arc plane: x = _u, y = binormal × x
  _x.copy(_u);
  const _y = new THREE.Vector3().crossVectors(_binormal, _x).normalize();

  const dot = THREE.MathUtils.clamp(_u.dot(_v), -1, 1);
  const angle = Math.acos(dot);

  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * angle;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const px = vertex.x + radius * (cos * _x.x + sin * _y.x);
    const py = vertex.y + radius * (cos * _x.y + sin * _y.y);
    const pz = vertex.z + radius * (cos * _x.z + sin * _y.z);
    points.push(new THREE.Vector3(px, py, pz));
  }
  return points;
}

/** Compute the angle in degrees between v→A and v→B. */
export function angleDegrees(
  vertex: THREE.Vector3,
  pointA: THREE.Vector3,
  pointB: THREE.Vector3,
): number {
  const a = new THREE.Vector3().subVectors(pointA, vertex);
  const b = new THREE.Vector3().subVectors(pointB, vertex);
  if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) return 0;
  a.normalize();
  b.normalize();
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1);
  return THREE.MathUtils.radToDeg(Math.acos(dot));
}

/** Sensible arc radius from the segments — 12% of mean leg length, capped. */
export function defaultArcRadius(
  vertex: THREE.Vector3,
  pointA: THREE.Vector3,
  pointB: THREE.Vector3,
  cap: number = 30,
): number {
  const lA = vertex.distanceTo(pointA);
  const lB = vertex.distanceTo(pointB);
  const mean = (lA + lB) / 2;
  return Math.min(mean * 0.12, cap);
}
