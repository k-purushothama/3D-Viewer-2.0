import * as THREE from 'three';
import type { CylinderParams } from '../PrimitiveKind';

export function makeCylinderGeometry(params: CylinderParams): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(
    params.radiusTop,
    params.radiusBottom,
    params.height,
    params.radialSegments,
    params.heightSegments,
    params.openEnded,
  );
}
