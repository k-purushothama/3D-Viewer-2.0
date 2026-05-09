import * as THREE from 'three';

/**
 * Returns the world-space scale needed to render a unit sphere as a screen-
 * constant disc of `pixelRadius` pixels at `position`.
 *
 * Works for both perspective and orthographic cameras. Result is clamped to
 * a small minimum so handles never collapse to zero in edge cases.
 */
export function screenConstantScale(
  camera: THREE.Camera,
  position: THREE.Vector3,
  viewportHeight: number,
  fallbackOrthoHalfHeight: number,
  pixelRadius: number = 2.5,
): number {
  const persp = camera as THREE.PerspectiveCamera;
  if (persp.isPerspectiveCamera) {
    const dist = Math.max(camera.position.distanceTo(position), 1e-3);
    const fovRad = THREE.MathUtils.degToRad(persp.fov);
    const worldPerPx = (2 * Math.tan(fovRad / 2) * dist) / Math.max(viewportHeight, 1);
    return Math.max(worldPerPx * pixelRadius, 0.05);
  }
  const ortho = camera as THREE.OrthographicCamera;
  if (ortho.isOrthographicCamera) {
    const halfH =
      Math.abs(ortho.top - ortho.bottom) / 2 || fallbackOrthoHalfHeight;
    const worldPerPx = (halfH * 2) / Math.max(viewportHeight, 1);
    return Math.max(worldPerPx * pixelRadius, 0.05);
  }
  return 1;
}
