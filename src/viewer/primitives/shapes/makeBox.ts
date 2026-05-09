import * as THREE from 'three';
import type { BoxParams } from '../PrimitiveKind';

export function makeBoxGeometry(params: BoxParams): THREE.BufferGeometry {
  return new THREE.BoxGeometry(
    params.width,
    params.height,
    params.depth,
    params.widthSegments,
    params.heightSegments,
    params.depthSegments,
  );
}
