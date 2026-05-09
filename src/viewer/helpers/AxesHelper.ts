import * as THREE from 'three';
import type { DisposalRegistry } from '../core/DisposalRegistry';

export class AxesHelper {
  readonly mesh: THREE.AxesHelper;
  private _visible: boolean;

  constructor(disposal: DisposalRegistry, visible = false) {
    this.mesh = new THREE.AxesHelper(50);
    disposal.track(this.mesh.geometry);
    const mat = this.mesh.material as THREE.LineBasicMaterial;
    disposal.track(mat);
    this.mesh.name = 'AxesHelper';
    this._visible = visible;
    this.mesh.visible = visible;
  }

  setVisible(visible: boolean): void {
    this._visible = visible;
    this.mesh.visible = visible;
  }

  isVisible(): boolean {
    return this._visible;
  }
}
