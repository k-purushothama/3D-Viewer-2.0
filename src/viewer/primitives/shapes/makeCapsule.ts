import * as THREE from 'three';
import type { CapsuleParams } from '../PrimitiveKind';

export function makeCapsuleGeometry(params: CapsuleParams): THREE.BufferGeometry {
  return new THREE.CapsuleGeometry(
    params.radius,
    params.length,
    params.capSegments,
    params.radialSegments,
  );
}
