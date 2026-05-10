import * as THREE from 'three';
import type { StageRegistry } from '../stages/StageRegistry';
import type { SceneManager } from '../core/SceneManager';

/**
 * One Group per stage that hosts plane visuals, parented directly under the
 * scene. Visibility is driven by the active stage. Mirrors AnnotationLayer.
 */
export class PlaneLayer {
  private layers: Map<string, THREE.Group> = new Map();
  private offActiveChanged: (() => void) | null = null;
  private offStagesChanged: (() => void) | null = null;

  constructor(
    private stages: StageRegistry,
    private manager?: SceneManager,
  ) {
    for (const stage of stages.list()) this.ensureLayer(stage.id);
    this.applyVisibility();
    if (this.manager) {
      this.offActiveChanged = this.manager.bus.on('stageChange', () => {
        this.applyVisibility();
      });
      this.offStagesChanged = this.manager.bus.on('stagesChanged', () => {
        for (const stage of this.stages.list()) this.ensureLayer(stage.id);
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
    group.userData.stageId = stageId;
    // Parent under scene if we have a manager; fall back to a detached group.
    if (this.manager) this.manager.scene.add(group);
    this.layers.set(stageId, group);
    return group;
  }

  private applyVisibility(): void {
    const activeId = this.stages.getActiveId();
    for (const [stageId, layer] of this.layers) {
      layer.visible = stageId === activeId;
    }
    this.manager?.requestRender();
  }

  getLayer(stageId: string): THREE.Group {
    return this.ensureLayer(stageId);
  }

  listLayers(): THREE.Group[] {
    return Array.from(this.layers.values());
  }

  dispose(): void {
    this.offActiveChanged?.();
    this.offStagesChanged?.();
    for (const layer of this.layers.values()) layer.removeFromParent();
    this.layers.clear();
  }
}
