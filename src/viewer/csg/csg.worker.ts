import { expose, transfer } from 'comlink';
import * as THREE from 'three';
import {
  computeBoundsTree,
  disposeBoundsTree,
  acceleratedRaycast,
} from 'three-mesh-bvh';
import {
  Brush,
  Evaluator,
  ADDITION,
  SUBTRACTION,
  INTERSECTION,
} from 'three-bvh-csg';

import type {
  BooleanRequest,
  BooleanResult,
  CSGApi,
} from './csgApi';
import type { ParsedGeometryPayload } from '../loaders/types';

// three-bvh-csg uses three-mesh-bvh internally — patch the prototypes here too.
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const evaluator = new Evaluator();
evaluator.useGroups = false;
// Default is ['position', 'uv', 'normal'] — but our worker rebuilds geometry
// without uv attributes (loaded STLs don't carry them), so reading
// geometry.attributes.uv.array throws inside three-bvh-csg. Restrict to the
// attributes we actually preserve across the worker boundary.
evaluator.attributes = ['position', 'normal'];

function buildGeometryFromPayload(
  payload: ParsedGeometryPayload,
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute(
    'position',
    new THREE.BufferAttribute(payload.positions, 3),
  );
  if (payload.normals && payload.normals.length === payload.positions.length) {
    geom.setAttribute(
      'normal',
      new THREE.BufferAttribute(payload.normals, 3),
    );
  }
  if (payload.indices) {
    geom.setIndex(new THREE.BufferAttribute(payload.indices, 1));
  }
  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  // three-bvh-csg works best with indexed geometry. If non-indexed, synthesize.
  if (!geom.index) {
    const count = (geom.getAttribute('position') as THREE.BufferAttribute).count;
    const indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) indices[i] = i;
    geom.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  // BVH must be present for three-bvh-csg.
  geom.computeBoundsTree();
  return geom;
}

/** Edge-count watertightness check. Counts directed edges; manifold meshes
 *  have every edge appear in exactly two opposite-direction copies. */
function countBoundaryEdges(geometry: THREE.BufferGeometry): number {
  const index = geometry.index;
  if (!index) return -1;
  const arr = index.array as ArrayLike<number>;
  const triCount = arr.length / 3;
  // Map of "min,max" → count.
  const edges = new Map<string, number>();
  for (let i = 0; i < triCount; i++) {
    const a = arr[i * 3]!;
    const b = arr[i * 3 + 1]!;
    const c = arr[i * 3 + 2]!;
    addEdge(edges, a, b);
    addEdge(edges, b, c);
    addEdge(edges, c, a);
  }
  let boundary = 0;
  for (const count of edges.values()) {
    if (count !== 2) boundary++;
  }
  return boundary;
}

function addEdge(map: Map<string, number>, a: number, b: number): void {
  const key = a < b ? `${a},${b}` : `${b},${a}`;
  map.set(key, (map.get(key) ?? 0) + 1);
}

/**
 * Drop triangles with sub-threshold area. three-bvh-csg occasionally produces
 * razor-thin slivers; filtering them keeps downstream BVH builds cheap and
 * avoids visual artifacts.
 */
function pruneDegenerateTriangles(
  positions: Float32Array,
  indices: Uint32Array,
  threshold = 1e-9,
): { positions: Float32Array; indices: Uint32Array } {
  const keptTri: number[] = [];
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]!;
    const ib = indices[i + 1]!;
    const ic = indices[i + 2]!;
    v0.set(positions[ia * 3]!, positions[ia * 3 + 1]!, positions[ia * 3 + 2]!);
    v1.set(positions[ib * 3]!, positions[ib * 3 + 1]!, positions[ib * 3 + 2]!);
    v2.set(positions[ic * 3]!, positions[ic * 3 + 1]!, positions[ic * 3 + 2]!);
    const e1 = v1.sub(v0);
    const e2 = v2.sub(v0);
    const cross = e1.cross(e2);
    const area2 = cross.lengthSq();
    if (area2 > threshold) {
      keptTri.push(ia, ib, ic);
    }
  }
  const newIndices = new Uint32Array(keptTri);
  return { positions, indices: newIndices };
}

/**
 * Read a Float32Array from either a BufferAttribute (.array) or an
 * InterleavedBufferAttribute (which has no .array — three-bvh-csg's evaluator
 * returns interleaved attributes, hence this helper).
 */
function attributeToFloat32(
  attr:
    | THREE.BufferAttribute
    | THREE.InterleavedBufferAttribute
    | undefined
    | null,
): Float32Array | null {
  if (!attr) return null;
  const itemSize = attr.itemSize;
  const count = attr.count;
  // Plain BufferAttribute exposes .array directly.
  const plainArr = (attr as THREE.BufferAttribute).array as
    | ArrayLike<number>
    | undefined;
  const isPlain = plainArr && plainArr.length === count * itemSize;
  if (isPlain) {
    return new Float32Array(plainArr as ArrayLike<number>);
  }
  // InterleavedBufferAttribute — extract per-component via getX/Y/Z/W. The
  // newer three.js typings dropped `getComponent` from InterleavedBufferAttribute,
  // and BufferAttribute supports both APIs, so the X/Y/Z/W variant is the
  // portable choice for both attribute kinds.
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < itemSize; k++) {
      const v =
        k === 0
          ? attr.getX(i)
          : k === 1
            ? attr.getY(i)
            : k === 2
              ? attr.getZ(i)
              : attr.getW(i);
      out[i * itemSize + k] = v;
    }
  }
  return out;
}

function serializeGeometryToPayload(
  geometry: THREE.BufferGeometry,
  fileName: string,
): ParsedGeometryPayload {
  const posAttr = geometry.getAttribute('position') as
    | THREE.BufferAttribute
    | THREE.InterleavedBufferAttribute
    | undefined;
  if (!posAttr || posAttr.count === 0) {
    return {
      positions: new Float32Array(),
      normals: null,
      indices: null,
      uvs: null,
      boundingBox: { min: [0, 0, 0], max: [0, 0, 0] },
      triangleCount: 0,
      fileName,
      partName: null,
    };
  }
  let positions = attributeToFloat32(posAttr) ?? new Float32Array();
  let indices: Uint32Array | null = null;
  if (geometry.index) {
    indices = new Uint32Array(geometry.index.array as ArrayLike<number>);
  }
  if (indices) {
    const pruned = pruneDegenerateTriangles(positions, indices);
    positions = pruned.positions;
    indices = pruned.indices;
  }

  const normalAttr = geometry.getAttribute('normal') as
    | THREE.BufferAttribute
    | THREE.InterleavedBufferAttribute
    | undefined;
  const normals = attributeToFloat32(normalAttr);

  // Bounding box.
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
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
    uvs: null,
    boundingBox: {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    },
    triangleCount,
    fileName,
    partName: null,
  };
}

const api: CSGApi = {
  async booleanOp(request: BooleanRequest): Promise<BooleanResult> {
    try {
      const geomA = buildGeometryFromPayload(request.a);
      const geomB = buildGeometryFromPayload(request.b);

      const aBoundary = countBoundaryEdges(geomA);
      const bBoundary = countBoundaryEdges(geomB);

      const matrixA = new THREE.Matrix4().fromArray(request.aMatrix);
      const matrixB = new THREE.Matrix4().fromArray(request.bMatrix);

      const brushA = new Brush(geomA);
      brushA.matrix.copy(matrixA);
      brushA.matrix.decompose(brushA.position, brushA.quaternion, brushA.scale);
      brushA.matrixAutoUpdate = false;
      brushA.updateMatrixWorld(true);

      const brushB = new Brush(geomB);
      brushB.matrix.copy(matrixB);
      brushB.matrix.decompose(brushB.position, brushB.quaternion, brushB.scale);
      brushB.matrixAutoUpdate = false;
      brushB.updateMatrixWorld(true);

      const csgOp =
        request.op === 'union'
          ? ADDITION
          : request.op === 'subtract'
            ? SUBTRACTION
            : INTERSECTION;

      const result = evaluator.evaluate(brushA, brushB, csgOp);

      // Recompute normals because three-bvh-csg may emit interpolated values
      // that don't match the new winding at boundaries.
      result.geometry.computeVertexNormals();

      const payload = serializeGeometryToPayload(
        result.geometry,
        `${request.op}-result`,
      );

      // Free intermediate geometries.
      try {
        geomA.disposeBoundsTree();
      } catch {
        /* noop */
      }
      try {
        geomB.disposeBoundsTree();
      } catch {
        /* noop */
      }
      geomA.dispose();
      geomB.dispose();
      result.geometry.dispose();

      const transfers: Transferable[] = [payload.positions.buffer];
      if (payload.normals) transfers.push(payload.normals.buffer);
      if (payload.indices) transfers.push(payload.indices.buffer);

      const ok: BooleanResult = {
        ok: true,
        opId: request.opId,
        payload,
        preflight: {
          aWatertight: aBoundary === 0,
          bWatertight: bBoundary === 0,
          aBoundaryEdges: Math.max(aBoundary, 0),
          bBoundaryEdges: Math.max(bBoundary, 0),
        },
      };
      return transfer(ok, transfers);
    } catch (err) {
      const message =
        err instanceof Error
          ? `${err.message}${err.stack ? `\n${err.stack}` : ''}`
          : String(err);
      return {
        ok: false,
        opId: request.opId,
        reason: message,
      };
    }
  },
};

expose(api);
