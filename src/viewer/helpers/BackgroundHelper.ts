import * as THREE from 'three';

const DEFAULT_BG = '#0a0c10';

export class BackgroundHelper {
  private color: THREE.Color;

  constructor(private scene: THREE.Scene, hex: string = DEFAULT_BG) {
    this.color = new THREE.Color(hex);
    this.scene.background = this.color;
  }

  setColor(hex: string): void {
    this.color.set(hex);
    this.scene.background = this.color;
  }
}
