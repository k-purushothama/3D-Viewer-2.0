import * as THREE from 'three';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import type { ParsedGeometryPayload } from './types';

/**
 * Rebuilds a THREE.Mesh on the main thread from worker-parsed typed arrays.
 * Computes vertex normals if the parser didn't provide them, builds a BVH for
 * raycasting, and constructs a default MeshStandardMaterial — material preset
 * is applied later by SceneObject.
 */
export function buildMeshFromPayload(
  payload: ParsedGeometryPayload,
  color: number,
  registry: DisposalRegistry,
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const geometry = registry.track(new THREE.BufferGeometry());

  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(payload.positions, 3),
  );

  if (payload.normals && payload.normals.length === payload.positions.length) {
    geometry.setAttribute(
      'normal',
      new THREE.BufferAttribute(payload.normals, 3),
    );
  }

  if (payload.indices) {
    geometry.setIndex(new THREE.BufferAttribute(payload.indices, 1));
  }

  if (payload.uvs) {
    geometry.setAttribute('uv', new THREE.BufferAttribute(payload.uvs, 2));
  }

  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }

  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(...payload.boundingBox.min),
    new THREE.Vector3(...payload.boundingBox.max),
  );
  geometry.computeBoundingSphere();

  // BVH for accelerated raycasting (tools layer).
  if (typeof geometry.computeBoundsTree === 'function') {
    try {
      geometry.computeBoundsTree();
    } catch (err) {
      console.warn('[meshFactory] computeBoundsTree failed', err);
    }
  }

  const material = registry.track(
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.55,
      metalness: 0.05,
      flatShading: false,
      side: THREE.DoubleSide,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    }),
  );

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}
