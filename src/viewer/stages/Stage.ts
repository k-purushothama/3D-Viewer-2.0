import * as THREE from 'three';
import type { DisposalRegistry } from '../core/DisposalRegistry';

export interface StageInit {
  id: string;
  label: string;
}

export class Stage {
  readonly id: string;
  readonly label: string;
  readonly root: THREE.Group;

  private _visible: boolean = true;

  constructor(init: StageInit) {
    this.id = init.id;
    this.label = init.label;
    this.root = new THREE.Group();
    this.root.name = `Stage:${init.id}`;
  }

  get visible(): boolean {
    return this._visible;
  }

  setVisible(v: boolean): void {
    this._visible = v;
    this.root.visible = v;
  }

  add(object: THREE.Object3D): void {
    this.root.add(object);
  }

  remove(object: THREE.Object3D): void {
    this.root.remove(object);
  }

  getBoundingBox(target = new THREE.Box3()): THREE.Box3 {
    target.makeEmpty();
    if (this.root.children.length === 0) return target;
    target.setFromObject(this.root, true);
    return target;
  }

  /** Removes & disposes every child of root. */
  clear(disposal: DisposalRegistry): void {
    while (this.root.children.length > 0) {
      const child = this.root.children[0]!;
      disposal.disposeObject(child);
    }
  }
}
