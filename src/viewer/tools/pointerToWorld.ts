import * as THREE from 'three';
import type { ToolContext } from './Tool';

export interface SurfaceHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  object: THREE.Mesh;
  /** Back-reference to SceneObject if available (mesh.userData.sceneObjectId). */
  sceneObjectId: string | null;
  /** Distance along the ray. */
  distance: number;
}

const _normalMatrix = new THREE.Matrix3();

/**
 * Raycast against the active stage's loaded meshes only. The annotation layer
 * group is excluded by tagging it with `userData.toolRaycast = 'skip'`.
 */
export function raycastSurface(
  ctx: ToolContext,
  options: { excludeAnnotations?: boolean } = {},
): SurfaceHit | null {
  const stage = ctx.stages.getActive();
  if (!stage) return null;

  const targets: THREE.Object3D[] = [];
  for (const child of stage.root.children) {
    if (
      options.excludeAnnotations !== false &&
      child.userData?.toolRaycast === 'skip'
    ) {
      continue;
    }
    targets.push(child);
  }
  if (targets.length === 0) return null;

  const intersects = ctx.raycaster.intersectObjects(targets, true);
  for (const hit of intersects) {
    if (!(hit.object as THREE.Mesh).isMesh) continue;
    if (hit.object.userData?.toolRaycast === 'skip') continue;
    if (hit.face) {
      const normal = hit.face.normal.clone();
      _normalMatrix.getNormalMatrix(hit.object.matrixWorld);
      normal.applyMatrix3(_normalMatrix).normalize();
      const mesh = hit.object as THREE.Mesh;
      const sceneObjectId =
        typeof mesh.userData?.sceneObjectId === 'string'
          ? (mesh.userData.sceneObjectId as string)
          : null;
      return {
        point: hit.point.clone(),
        normal,
        object: mesh,
        sceneObjectId,
        distance: hit.distance,
      };
    }
  }
  return null;
}

/**
 * Free-floating fallback: project the pointer ray onto a camera-facing plane
 * positioned at `referencePoint`. Used when a tool needs a position but the
 * cursor isn't over any mesh.
 */
export function projectOnViewPlane(
  ctx: ToolContext,
  referencePoint?: THREE.Vector3,
): THREE.Vector3 {
  const camera = ctx.manager.camera.activeCamera;
  const cameraPos = new THREE.Vector3();
  camera.getWorldPosition(cameraPos);
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);

  const anchor = referencePoint
    ? referencePoint.clone()
    : cameraPos.clone().addScaledVector(forward, 1);

  const plane = new THREE.Plane();
  plane.setFromNormalAndCoplanarPoint(forward.clone().negate(), anchor);

  const target = new THREE.Vector3();
  ctx.raycaster.ray.intersectPlane(plane, target);
  if (!target || Number.isNaN(target.x)) {
    return cameraPos.clone().addScaledVector(forward, 1);
  }
  return target;
}

/**
 * Raycast the active stage's annotation layer for selection / handle picking.
 * Returns the first intersected annotation visual or handle.
 */
export function raycastAnnotations(
  ctx: ToolContext,
): THREE.Intersection[] {
  const stage = ctx.stages.getActive();
  if (!stage) return [];

  const layers: THREE.Object3D[] = [];
  for (const child of stage.root.children) {
    if (child.userData?.annotationLayer) layers.push(child);
  }
  if (layers.length === 0) return [];
  return ctx.raycaster.intersectObjects(layers, true);
}
