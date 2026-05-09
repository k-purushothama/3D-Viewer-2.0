import * as THREE from 'three';
import type { SphereParams } from '../PrimitiveKind';

export function makeSphereGeometry(params: SphereParams): THREE.BufferGeometry {
  return new THREE.SphereGeometry(
    params.radius,
    params.widthSegments,
    params.heightSegments,
  );
}
