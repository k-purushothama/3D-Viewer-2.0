import * as THREE from 'three';

/** Compute the plane normal (unit) from three points. Returns null if degenerate. */
export function normalFromThreePoints(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
): THREE.Vector3 | null {
  const v1 = new THREE.Vector3().subVectors(p2, p1);
  const v2 = new THREE.Vector3().subVectors(p3, p1);
  const n = new THREE.Vector3().crossVectors(v1, v2);
  if (n.lengthSq() < 1e-8) return null;
  return n.normalize();
}

/** Centroid of N points. Caller ensures len > 0. */
export function centroid(points: THREE.Vector3[]): THREE.Vector3 {
  const out = new THREE.Vector3();
  for (const p of points) out.add(p);
  out.divideScalar(points.length);
  return out;
}

/**
 * Build a 3D mirror matrix for a plane defined by point + unit normal.
 *
 *   M = T(p) · R · T(-p)
 * where R = I - 2nnᵀ
 *
 * Apply with `mesh.applyMatrix4(M)`. Reflection negates determinant, so
 * caller must flip face winding (or set material to DoubleSide).
 */
export function reflectionMatrix(
  point: THREE.Vector3,
  normal: THREE.Vector3,
): THREE.Matrix4 {
  const n = normal.clone().normalize();
  const x = n.x;
  const y = n.y;
  const z = n.z;
  // R = I - 2nnᵀ (3×3)
  const r00 = 1 - 2 * x * x;
  const r01 = -2 * x * y;
  const r02 = -2 * x * z;
  const r10 = -2 * y * x;
  const r11 = 1 - 2 * y * y;
  const r12 = -2 * y * z;
  const r20 = -2 * z * x;
  const r21 = -2 * z * y;
  const r22 = 1 - 2 * z * z;
  // Translation = 2(n·p)n
  const d = 2 * n.dot(point);
  const tx = d * x;
  const ty = d * y;
  const tz = d * z;
  const m = new THREE.Matrix4();
  m.set(
    r00, r01, r02, tx,
    r10, r11, r12, ty,
    r20, r21, r22, tz,
      0,   0,   0,  1,
  );
  return m;
}

/**
 * Reverse triangle winding on an indexed BufferGeometry (or a non-indexed one).
 * Required after applying a reflection matrix so face normals re-cohere with
 * the geometry orientation.
 */
export function flipWinding(geometry: THREE.BufferGeometry): void {
  const index = geometry.index;
  if (index) {
    const arr = index.array as Uint32Array | Uint16Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1]!;
      arr[i + 1] = arr[i + 2]!;
      arr[i + 2] = tmp;
    }
    index.needsUpdate = true;
  } else {
    const pos = geometry.getAttribute('position');
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 9) {
      // Swap vertex 1 and 2 (indices i+3..i+5 with i+6..i+8).
      for (let k = 0; k < 3; k++) {
        const tmp = arr[i + 3 + k]!;
        arr[i + 3 + k] = arr[i + 6 + k]!;
        arr[i + 6 + k] = tmp;
      }
    }
    pos.needsUpdate = true;
  }
  geometry.computeVertexNormals();
}

/** Diagonal length of a Box3 (for sizing planes proportionally). */
export function boxDiagonal(box: THREE.Box3): number {
  if (box.isEmpty()) return 0;
  const size = new THREE.Vector3();
  box.getSize(size);
  return size.length();
}
