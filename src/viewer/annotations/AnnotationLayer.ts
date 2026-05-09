import * as THREE from 'three';
import type { StageController } from '../stages/StageController';
import type { SceneManager } from '../core/SceneManager';

/**
 * Hosts one Group per stage, parented under stage.root so visibility cascades
 * with the stage. The group is tagged with userData so raycasters know to
 * skip it when looking for surfaces.
 */
export class AnnotationLayer {
  private layers: Map<string, THREE.Group> = new Map();

  constructor(
    private stages: StageController,
    private _manager: SceneManager,
  ) {
    for (const stage of stages.list()) {
      this.ensureLayer(stage.id);
    }
  }

  /** Ensure a layer Group exists for the given stage. */
  private ensureLayer(stageId: string): THREE.Group {
    const existing = this.layers.get(stageId);
    if (existing) return existing;
    const stage = this.stages.getStage(stageId);
    if (!stage) {
      throw new Error(`AnnotationLayer: no stage "${stageId}"`);
    }
    const group = new THREE.Group();
    group.name = `AnnotationLayer:${stageId}`;
    group.userData.annotationLayer = true;
    group.userData.toolRaycast = 'skip';
    stage.add(group);
    this.layers.set(stageId, group);
    return group;
  }

  getLayer(stageId: string): THREE.Group {
    return this.ensureLayer(stageId);
  }

  /** All annotation groups, flattened. */
  listLayers(): THREE.Group[] {
    return Array.from(this.layers.values());
  }

  dispose(): void {
    for (const layer of this.layers.values()) {
      layer.removeFromParent();
    }
    this.layers.clear();
  }
}
