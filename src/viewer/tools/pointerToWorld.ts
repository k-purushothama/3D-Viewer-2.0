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
 * Raycast against pickable surfaces — SceneObjects under worldRoot AND
 * (when `includePlanes` is true, the default) any plane visuals visible in
 * the active stage. Useful so measurement tools can also land on a plane
 * face: clinically a plane is just another reference surface.
 */
export function raycastSurface(
  ctx: ToolContext,
  options: { includePlanes?: boolean } = {},
): SurfaceHit | null {
  // Off by default: most tools (Plane creation, Mirror, primitive picking)
  // want to hit only the underlying anatomy, not the reference planes
  // floating in front of it. Measurement tools opt in.
  const includePlanes = options.includePlanes === true;
  const targets: THREE.Object3D[] = ctx.stages.worldRoot.children.filter(
    (c) => c.visible,
  );
  if (includePlanes) {
    for (const child of ctx.manager.scene.children) {
      if (child.userData?.planeLayer && child.visible) targets.push(child);
    }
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
 * Raycast the active stage's annotation layer. The AnnotationLayer toggles
 * each per-stage group's `.visible` based on the active stage, so we just
 * walk the manager.scene's annotation-tagged groups and pick the visible one.
 */
export function raycastAnnotations(
  ctx: ToolContext,
): THREE.Intersection[] {
  const layers: THREE.Object3D[] = [];
  for (const child of ctx.manager.scene.children) {
    if (child.userData?.annotationLayer && child.visible) layers.push(child);
  }
  if (layers.length === 0) return [];
  return ctx.raycaster.intersectObjects(layers, true);
}
