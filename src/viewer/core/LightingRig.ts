import * as THREE from 'three';

/**
 * Branding lighting recipe — clinical, balanced, no dramatic shadows.
 *   ambient        white,        0.6
 *   hemisphere     #cfd9e8 sky / #3a2f24 ground, 0.55
 *   directional 1  #fff6e8,  1.7,  pos (1, 1.2, 0.9)
 *   directional 2  #d8e6ff,  0.5,  pos (-1, -0.4, -0.6)
 *   directional 3  #ffe9d0,  0.5,  pos (0, -0.6, -1)
 */
export class LightingRig {
  readonly group: THREE.Group;

  private ambient: THREE.AmbientLight;
  private hemi: THREE.HemisphereLight;
  private dir1: THREE.DirectionalLight;
  private dir2: THREE.DirectionalLight;
  private dir3: THREE.DirectionalLight;

  private baseIntensities: number[];

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'LightingRig';

    this.ambient = new THREE.AmbientLight(0xffffff, 0.6);

    this.hemi = new THREE.HemisphereLight(0xcfd9e8, 0x3a2f24, 0.55);

    this.dir1 = new THREE.DirectionalLight(0xfff6e8, 1.7);
    this.dir1.position.set(1, 1.2, 0.9);

    this.dir2 = new THREE.DirectionalLight(0xd8e6ff, 0.5);
    this.dir2.position.set(-1, -0.4, -0.6);

    this.dir3 = new THREE.DirectionalLight(0xffe9d0, 0.5);
    this.dir3.position.set(0, -0.6, -1);

    this.baseIntensities = [
      this.ambient.intensity,
      this.hemi.intensity,
      this.dir1.intensity,
      this.dir2.intensity,
      this.dir3.intensity,
    ];

    this.group.add(this.ambient, this.hemi, this.dir1, this.dir2, this.dir3);
  }

  setIntensityScale(scale: number): void {
    this.ambient.intensity = this.baseIntensities[0]! * scale;
    this.hemi.intensity = this.baseIntensities[1]! * scale;
    this.dir1.intensity = this.baseIntensities[2]! * scale;
    this.dir2.intensity = this.baseIntensities[3]! * scale;
    this.dir3.intensity = this.baseIntensities[4]! * scale;
  }

  dispose(): void {
    this.ambient.dispose();
    this.hemi.dispose();
    this.dir1.dispose();
    this.dir2.dispose();
    this.dir3.dispose();
    this.group.removeFromParent();
  }
}
