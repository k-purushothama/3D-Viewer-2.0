import * as THREE from 'three';
import type { StageRegistry } from '../stages/StageRegistry';
import type { SceneManager } from '../core/SceneManager';

/**
 * Hosts one Group per stage, parented directly under the scene. Annotations
 * are still per-stage in the new shared-pool model — they just no longer
 * piggyback on a stage's Group. Visibility is driven by subscribing to active
 * stage changes.
 *
 * The group is tagged with userData so raycasters know to skip it when
 * looking for surfaces.
 */
export class AnnotationLayer {
  private layers: Map<string, THREE.Group> = new Map();
  private offActiveChanged: () => void;
  private offStagesChanged: () => void;

  constructor(
    private stages: StageRegistry,
    private manager: SceneManager,
  ) {
    for (const stage of stages.list()) {
      this.ensureLayer(stage.id);
    }
    this.applyVisibility();
    this.offActiveChanged = this.manager.bus.on('stageChange', () => {
      this.applyVisibility();
    });
    this.offStagesChanged = this.manager.bus.on('stagesChanged', () => {
      // New stages may have appeared.
      for (const stage of this.stages.list()) this.ensureLayer(stage.id);
      // Drop layers for stages that no longer exist.
      for (const id of Array.from(this.layers.keys())) {
        if (!this.stages.getStage(id)) {
          const layer = this.layers.get(id);
          if (layer) layer.removeFromParent();
          this.layers.delete(id);
        }
      }
      this.applyVisibility();
    });
  }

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
    group.userData.stageId = stageId;
    this.manager.scene.add(group);
    this.layers.set(stageId, group);
    return group;
  }

  private applyVisibility(): void {
    const activeId = this.stages.getActiveId();
    for (const [stageId, layer] of this.layers) {
      layer.visible = stageId === activeId;
    }
    this.manager.requestRender();
  }

  getLayer(stageId: string): THREE.Group {
    return this.ensureLayer(stageId);
  }

  listLayers(): THREE.Group[] {
    return Array.from(this.layers.values());
  }

  dispose(): void {
    this.offActiveChanged();
    this.offStagesChanged();
    for (const layer of this.layers.values()) {
      layer.removeFromParent();
    }
    this.layers.clear();
  }
}
