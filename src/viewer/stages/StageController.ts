import type * as THREE from 'three';
import { Stage } from './Stage';
import type { StageInit } from './Stage';
import type { EventBus } from '../core/EventBus';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import type { ViewerEvents } from '../core/types';

export class StageController {
  private stages: Map<string, Stage> = new Map();
  private activeId: string | null = null;

  constructor(
    private scene: THREE.Scene,
    private bus: EventBus<ViewerEvents>,
    private disposal: DisposalRegistry,
  ) {}

  createStage(init: StageInit): Stage {
    if (this.stages.has(init.id)) {
      throw new Error(`Stage "${init.id}" already exists`);
    }
    const stage = new Stage(init);
    this.stages.set(init.id, stage);
    this.scene.add(stage.root);
    // New stages start hidden until activated.
    if (this.activeId !== init.id) stage.setVisible(false);
    return stage;
  }

  getStage(id: string): Stage | undefined {
    return this.stages.get(id);
  }

  list(): Stage[] {
    return Array.from(this.stages.values());
  }

  setActive(id: string): void {
    if (!this.stages.has(id)) {
      throw new Error(`Stage "${id}" not found`);
    }
    if (this.activeId === id) return;
    const previous = this.activeId;
    for (const [stageId, stage] of this.stages) {
      stage.setVisible(stageId === id);
    }
    this.activeId = id;
    this.bus.emit('stageChange', { previous, current: id });
  }

  getActiveId(): string | null {
    return this.activeId;
  }

  getActive(): Stage | null {
    return this.activeId ? this.stages.get(this.activeId) ?? null : null;
  }

  removeStage(id: string): void {
    const stage = this.stages.get(id);
    if (!stage) return;
    stage.clear(this.disposal);
    this.scene.remove(stage.root);
    this.stages.delete(id);
    if (this.activeId === id) this.activeId = null;
  }

  dispose(): void {
    for (const stage of this.stages.values()) {
      stage.clear(this.disposal);
      this.scene.remove(stage.root);
    }
    this.stages.clear();
    this.activeId = null;
  }
}
