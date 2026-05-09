import * as THREE from 'three';
import type { PrimitiveKind, PrimitiveParams } from './PrimitiveKind';
import { makeSphereGeometry } from './shapes/makeSphere';
import { makeBoxGeometry } from './shapes/makeBox';
import { makeCylinderGeometry } from './shapes/makeCylinder';
import { makeConeGeometry } from './shapes/makeCone';
import { makeTorusGeometry } from './shapes/makeTorus';
import { makeCapsuleGeometry } from './shapes/makeCapsule';

/**
 * Build a fresh BufferGeometry for the given parametric primitive. Caller is
 * responsible for tracking the result via DisposalRegistry.
 */
export function buildPrimitiveGeometry(
  params: PrimitiveParams,
): THREE.BufferGeometry {
  switch (params.kind) {
    case 'sphere':
      return makeSphereGeometry(params);
    case 'box':
      return makeBoxGeometry(params);
    case 'cylinder':
      return makeCylinderGeometry(params);
    case 'cone':
      return makeConeGeometry(params);
    case 'torus':
      return makeTorusGeometry(params);
    case 'capsule':
      return makeCapsuleGeometry(params);
  }
}

/** Triangle count for the rebuilt geometry. */
export function triangleCountFor(geometry: THREE.BufferGeometry): number {
  if (geometry.index) return geometry.index.count / 3;
  const pos = geometry.getAttribute('position');
  return pos ? pos.count / 3 : 0;
}

/**
 * Mapping from primitive kind to its file-extension-style badge. Used by the
 * sidebar in place of STL/OBJ/3MF for primitives.
 */
export function primitiveBadge(kind: PrimitiveKind): string {
  switch (kind) {
    case 'sphere':
      return 'SPH';
    case 'box':
      return 'BOX';
    case 'cylinder':
      return 'CYL';
    case 'cone':
      return 'CON';
    case 'torus':
      return 'TOR';
    case 'capsule':
      return 'CAP';
  }
}
