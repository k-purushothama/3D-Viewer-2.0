import * as THREE from 'three';
import type { ConeParams } from '../PrimitiveKind';

export function makeConeGeometry(params: ConeParams): THREE.BufferGeometry {
  return new THREE.ConeGeometry(
    params.radius,
    params.height,
    params.radialSegments,
    params.heightSegments,
    params.openEnded,
  );
}
