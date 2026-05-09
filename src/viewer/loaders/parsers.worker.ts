import { expose, transfer } from 'comlink';
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import type { ParsedGeometryPayload, ParsedMultiPayload } from './types';
import type { ParserApi } from './parserApi';

/**
 * Web Worker that runs Three.js loaders on a worker thread and returns
 * transferable typed arrays back. The worker never instantiates a renderer or
 * touches the DOM — main thread rebuilds BufferGeometry from the arrays.
 */

function copyTypedArray<T extends Float32Array | Uint32Array>(
  source: ArrayLike<number> | T | undefined,
  ctor: new (length: number) => T,
): T | null {
  if (!source) return null;
  const len = (source as ArrayLike<number>).length;
  if (!len) return null;
  const out = new ctor(len);
  for (let i = 0; i < len; i++) out[i] = (source as ArrayLike<number>)[i]!;
  return out;
}

function geometryToPayload(
  geometry: THREE.BufferGeometry,
  fileName: string,
  partName: string | null,
): ParsedGeometryPayload | null {
  const positionAttr = geometry.getAttribute('position') as
    | THREE.BufferAttribute
    | undefined;
  if (!positionAttr || positionAttr.count === 0) return null;

  const positions = copyTypedArray(
    positionAttr.array as ArrayLike<number>,
    Float32Array,
  );
  if (!positions || positions.length < 9) return null;

  const normalAttr = geometry.getAttribute('normal') as
    | THREE.BufferAttribute
    | undefined;
  const normals = normalAttr
    ? copyTypedArray(normalAttr.array as ArrayLike<number>, Float32Array)
    : null;

  const indexAttr = geometry.index;
  const indices = indexAttr
    ? copyTypedArray(indexAttr.array as ArrayLike<number>, Uint32Array)
    : null;

  const uvAttr = geometry.getAttribute('uv') as
    | THREE.BufferAttribute
    | undefined;
  const uvs = uvAttr
    ? copyTypedArray(uvAttr.array as ArrayLike<number>, Float32Array)
    : null;

  // Bounding box from positions.
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const triangleCount = indices
    ? indices.length / 3
    : positions.length / 9;

  return {
    positions,
    normals,
    indices,
    uvs,
    boundingBox: {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    },
    triangleCount,
    fileName,
    partName,
  };
}

function bakeWorldTransform(mesh: THREE.Mesh): THREE.BufferGeometry {
  // Bake the mesh's worldMatrix into a cloned geometry so per-mesh transforms
  // from OBJ / 3MF groups end up in the resulting positions. Original geometry
  // is not mutated.
  mesh.updateMatrixWorld(true);
  const clone = mesh.geometry.clone();
  if (!mesh.matrixWorld.equals(new THREE.Matrix4())) {
    clone.applyMatrix4(mesh.matrixWorld);
  }
  return clone;
}

function extractMeshesFromGroup(
  root: THREE.Object3D,
  fileName: string,
): ParsedGeometryPayload[] {
  root.updateMatrixWorld(true);
  const parts: ParsedGeometryPayload[] = [];
  root.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mesh = node as THREE.Mesh;
    const geom = bakeWorldTransform(mesh);
    const partName = mesh.name && mesh.name.length > 0 ? mesh.name : null;
    const payload = geometryToPayload(geom, fileName, partName);
    geom.dispose();
    if (payload) parts.push(payload);
  });
  return parts;
}

function buildTransferList(payload: ParsedMultiPayload): Transferable[] {
  const transfers: Transferable[] = [];
  for (const part of payload.parts) {
    transfers.push(part.positions.buffer);
    if (part.normals) transfers.push(part.normals.buffer);
    if (part.indices) transfers.push(part.indices.buffer);
    if (part.uvs) transfers.push(part.uvs.buffer);
  }
  return transfers;
}

const api: ParserApi = {
  async parseSTL(buffer, fileName) {
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    const payload = geometryToPayload(geometry, fileName, null);
    geometry.dispose();
    if (!payload) {
      throw new Error(`STL "${fileName}" produced no geometry.`);
    }
    const out: ParsedMultiPayload = { parts: [payload] };
    return transfer(out, buildTransferList(out));
  },

  async parseOBJ(text, fileName) {
    const loader = new OBJLoader();
    const group = loader.parse(text);
    const parts = extractMeshesFromGroup(group, fileName);
    if (parts.length === 0) {
      throw new Error(`OBJ "${fileName}" contained no mesh data.`);
    }
    const out: ParsedMultiPayload = { parts };
    return transfer(out, buildTransferList(out));
  },

  async parse3MF(buffer, fileName) {
    const loader = new ThreeMFLoader();
    const group = loader.parse(buffer);
    const parts = extractMeshesFromGroup(group, fileName);
    if (parts.length === 0) {
      throw new Error(`3MF "${fileName}" contained no mesh data.`);
    }
    const out: ParsedMultiPayload = { parts };
    return transfer(out, buildTransferList(out));
  },
};

expose(api);
