import * as THREE from 'three';
import type { DisposalRegistry } from '../core/DisposalRegistry';

const HIGHLIGHT_COLOR = 0xf37021;
// Thin, even rim — the previous 1.015 read as a fat collar around the mesh
// silhouette and was distracting at close zoom. 1.004 gives a single-pixel
// edge that still reads as "selected" without bloating the outline.
const HIGHLIGHT_SCALE = 1.004;

/**
 * Single shared overlay mesh that renders an outline-glow around the
 * currently selected SceneObject. Implementation: BackSide mesh slightly
 * inflated, with the same geometry as the target. Cheap — geometry is
 * shared, no extra GPU upload.
 */
export class SelectionHighlight {
  private mesh: THREE.Mesh;

  constructor(disposal: DisposalRegistry) {
    const placeholderGeom = new THREE.BufferGeometry();
    const material = disposal.track(
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLOR,
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.mesh = new THREE.Mesh(placeholderGeom, material);
    this.mesh.name = 'SelectionHighlight';
    this.mesh.userData.toolRaycast = 'skip';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    this.mesh.scale.setScalar(HIGHLIGHT_SCALE);
  }

  /** Parent the overlay under the target so it inherits world transform. */
  show(target: THREE.Mesh): void {
    if (this.mesh.parent !== target) {
      this.mesh.removeFromParent();
      target.add(this.mesh);
    }
    // Geometry reference is shared — no GPU re-upload.
    if (this.mesh.geometry !== target.geometry) {
      this.mesh.geometry = target.geometry;
    }
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
    this.mesh.removeFromParent();
  }

  dispose(): void {
    this.hide();
    // Material disposed via the registry.
  }
}
