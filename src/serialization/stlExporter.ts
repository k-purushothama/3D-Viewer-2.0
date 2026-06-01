import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import type { Plane, SceneObject } from '@/viewer';

/**
 * STL export utilities. Every exported mesh has the live world transform
 * baked into vertex positions — so the file reflects the planning pose
 * (Transform/Mirror/etc.), not the original file's coordinate frame. This
 * matches what surgeons expect when they hand the STL off to a planning
 * tool or 3D printer downstream.
 */

const exporter = new STLExporter();

/** Bake an object's current world matrix into a fresh BufferGeometry and
 *  emit binary STL bytes. The source geometry is left untouched. */
export function sceneObjectToStl(obj: SceneObject): ArrayBuffer {
  const baked = bakeGeometryToWorld(obj.mesh);
  const tempMesh = new THREE.Mesh(baked, new THREE.MeshBasicMaterial());
  const out = exporter.parse(tempMesh, { binary: true }) as DataView;
  // STLExporter typing in three 0.160 is loose — the binary form returns a
  // DataView whose underlying buffer is the binary file. Cast to ArrayBuffer
  // for the caller (zip writer / Blob) and dispose the temp geometry.
  baked.dispose();
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

/** Export a Plane as a small triangulated STL (two triangles forming the
 *  plane quad). Useful for handing the planner's reference geometry to
 *  external CAD tools. The quad sits in world space at the plane's point
 *  and faces along its normal. */
export function planeToStl(plane: Plane): ArrayBuffer {
  const halfW = (plane.width > 0 ? plane.width : 100) / 2;
  const halfH = (plane.height > 0 ? plane.height : 100) / 2;

  // Build a unit quad on XY then orient it via the plane's quaternion.
  const positions = new Float32Array([
    -halfW, -halfH, 0,
    halfW, -halfH, 0,
    halfW, halfH, 0,
    -halfW, halfH, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.computeVertexNormals();

  // Orient the quad so its +Z aligns with the plane's normal, then translate
  // to the plane's point. PlaneVisual uses the same convention.
  const m = new THREE.Matrix4();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    plane.normal.clone().normalize(),
  );
  m.makeRotationFromQuaternion(quat);
  m.setPosition(plane.point);
  geom.applyMatrix4(m);

  const tempMesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial());
  const out = exporter.parse(tempMesh, { binary: true }) as DataView;
  geom.dispose();
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

/**
 * Clone the mesh's geometry and pre-apply its world matrix to every vertex
 * (and a normal-matrix rotation to the normals). The returned geometry
 * stands alone — STLExporter doesn't need to know about the mesh transform.
 */
function bakeGeometryToWorld(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateMatrixWorld(true);
  const clone = mesh.geometry.clone();
  clone.applyMatrix4(mesh.matrixWorld);
  return clone;
}

/**
 * Pick a safe filename for the STL. Replaces characters that are illegal in
 * common filesystems (and zip entry names) so the resulting archive opens
 * cleanly on Windows + macOS without renaming.
 */
export function safeStlFilename(base: string): string {
  const trimmed = base.replace(/\.(stl|obj|3mf|ply|gltf|glb|json)$/i, '').trim();
  const cleaned = trimmed.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ');
  return `${cleaned || 'object'}.stl`;
}
