import * as THREE from 'three';
import {
  computeBoundsTree,
  disposeBoundsTree,
  acceleratedRaycast,
} from 'three-mesh-bvh';

/**
 * Side-effect import: monkey-patches BufferGeometry and Mesh prototypes so
 * every geometry can build a BVH and every mesh raycasts via that tree.
 * Imported once from `viewer/index.ts`.
 */

declare module 'three' {
  interface BufferGeometry {
    computeBoundsTree: typeof computeBoundsTree;
    disposeBoundsTree: typeof disposeBoundsTree;
    // `boundsTree` is already declared on BufferGeometry by three-mesh-bvh,
    // so we deliberately don't redeclare it here — re-declaring with a
    // different type (e.g. `unknown`) is a TS declaration-merge error.
  }
}

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;
