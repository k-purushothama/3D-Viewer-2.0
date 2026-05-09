import * as THREE from 'three';
import type { StageController } from '../stages/StageController';

/**
 * One Group per stage that hosts plane visuals. Mirrors AnnotationLayer.
 * Tagged with userData so surface raycasts skip it; selectable via the
 * 'select' raycast tag on individual plane parts.
 */
export class PlaneLayer {
  private layers: Map<string, THREE.Group> = new Map();

  constructor(private stages: StageController) {
    for (const stage of stages.list()) this.ensureLayer(stage.id);
  }

  private ensureLayer(stageId: string): THREE.Group {
    const existing = this.layers.get(stageId);
    if (existing) return existing;
    const stage = this.stages.getStage(stageId);
    if (!stage) throw new Error(`PlaneLayer: no stage "${stageId}"`);
    const group = new THREE.Group();
    group.name = `PlaneLayer:${stageId}`;
    group.userData.planeLayer = true;
    group.userData.toolRaycast = 'plane';
    stage.add(group);
    this.layers.set(stageId, group);
    return group;
  }

  getLayer(stageId: string): THREE.Group {
    return this.ensureLayer(stageId);
  }

  listLayers(): THREE.Group[] {
    return Array.from(this.layers.values());
  }

  dispose(): void {
    for (const layer of this.layers.values()) layer.removeFromParent();
    this.layers.clear();
  }
}
