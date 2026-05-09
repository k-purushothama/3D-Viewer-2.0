import * as THREE from 'three';
import type { DisposalRegistry } from '../core/DisposalRegistry';

/**
 * Subtle ground grid on the XZ plane. Two-tone — center axes brighter than
 * grid lines. Material is set transparent so the grid fades into the dark
 * viewport background.
 */
export class GridHelper {
  readonly mesh: THREE.GridHelper;
  private _visible = true;

  constructor(disposal: DisposalRegistry) {
    this.mesh = new THREE.GridHelper(2000, 200, 0x3a4351, 0x232a35);
    const mat = this.mesh.material as THREE.LineBasicMaterial | THREE.LineBasicMaterial[];
    if (Array.isArray(mat)) {
      for (const m of mat) {
        m.transparent = true;
        m.opacity = 0.35;
        disposal.track(m);
      }
    } else {
      mat.transparent = true;
      mat.opacity = 0.35;
      disposal.track(mat);
    }
    disposal.track(this.mesh.geometry);
    this.mesh.name = 'GridHelper';
    // Push slightly downward so it's clearly a ground.
    this.mesh.position.y = 0;
  }

  setVisible(visible: boolean): void {
    this._visible = visible;
    this.mesh.visible = visible;
  }

  isVisible(): boolean {
    return this._visible;
  }
}
