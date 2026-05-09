import * as THREE from 'three';
import type { TorusParams } from '../PrimitiveKind';

export function makeTorusGeometry(params: TorusParams): THREE.BufferGeometry {
  return new THREE.TorusGeometry(
    params.radius,
    params.tube,
    params.radialSegments,
    params.tubularSegments,
  );
}
