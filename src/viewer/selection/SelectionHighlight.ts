import * as THREE from 'three';
import type { DisposalRegistry } from '../core/DisposalRegistry';

const HIGHLIGHT_COLOR = 0xf37021;
// Thin, even rim — the previous 1.015 read as a fat collar around the mesh
// silhouette and was distracting at close zoom. 1.004 gives a single-pixel
// edge that still reads as "selected" without bloating the outline.
const HIGHLIGHT_SCALE = 1.004;

/**
 * Renders an outline-glow around the currently selected SceneObject(s).
 * Supports a multi-selection: one lightweight overlay mesh per selected
 * target, each a slightly inflated BackSide copy sharing the target's
 * geometry (no extra GPU upload) and a single shared material.
 */
export class SelectionHighlight {
  private material: THREE.MeshBasicMaterial;
  /** target mesh → its overlay mesh (parented under the target). */
  private overlays = new Map<THREE.Mesh, THREE.Mesh>();

  constructor(disposal: DisposalRegistry) {
    this.material = disposal.track(
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLOR,
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  }

  private makeOverlay(target: THREE.Mesh): THREE.Mesh {
    const overlay = new THREE.Mesh(target.geometry, this.material);
    overlay.name = 'SelectionHighlight';
    overlay.userData.toolRaycast = 'skip';
    // The overlay shares the single highlight material and is parented under
    // the target mesh. Flag it so DisposalRegistry.disposeObject detaches it
    // (instead of disposing the shared material) when the target is deleted.
    overlay.userData.skipDispose = true;
    overlay.frustumCulled = false;
    overlay.renderOrder = 5;
    overlay.scale.setScalar(HIGHLIGHT_SCALE);
    return overlay;
  }

  /**
   * Sync the highlighted set to exactly `targets`. Overlays for de-selected
   * meshes are removed; new targets get a fresh overlay; existing overlays
   * re-bind to their target's current geometry (e.g. after a CSG re-mesh).
   */
  setTargets(targets: THREE.Mesh[]): void {
    const wanted = new Set(targets);
    // Drop overlays for meshes no longer selected.
    for (const [target, overlay] of this.overlays) {
      if (!wanted.has(target)) {
        overlay.removeFromParent();
        this.overlays.delete(target);
      }
    }
    // Add / refresh overlays for the current selection.
    for (const target of targets) {
      let overlay = this.overlays.get(target);
      if (!overlay) {
        overlay = this.makeOverlay(target);
        this.overlays.set(target, overlay);
      }
      if (overlay.geometry !== target.geometry) overlay.geometry = target.geometry;
      if (overlay.parent !== target) {
        overlay.removeFromParent();
        target.add(overlay);
      }
      overlay.visible = true;
    }
  }

  /** Convenience for single-target callers. */
  show(target: THREE.Mesh): void {
    this.setTargets([target]);
  }

  /** Remove every overlay. */
  hide(): void {
    for (const overlay of this.overlays.values()) overlay.removeFromParent();
    this.overlays.clear();
  }

  dispose(): void {
    this.hide();
    // Material disposed via the registry.
  }
}
