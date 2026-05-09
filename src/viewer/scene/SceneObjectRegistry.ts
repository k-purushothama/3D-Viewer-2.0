import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { StageController } from '../stages/StageController';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import { SceneObject } from './SceneObject';

export interface SceneObjectRegistryEvents {
  added: { object: SceneObject };
  removed: { id: string; stageId: string };
  changed: { id: string };
  cleared: void;
  [key: string]: unknown;
}

/**
 * Source of truth for all loaded SceneObjects. Owns the bidirectional bridge
 * between the engine (which knows about Three.js Meshes) and React (which
 * subscribes to bus events to render the sidebar).
 */
export class SceneObjectRegistry {
  readonly bus = new EventBus<SceneObjectRegistryEvents>();
  private byId = new Map<string, SceneObject>();
  private byStage = new Map<string, Set<string>>();

  constructor(
    private sceneManager: SceneManager,
    private stages: StageController,
    private disposal: DisposalRegistry,
  ) {}

  /** Mutation callback consumed by SceneObject. */
  onObjectMutate = (id: string): void => {
    this.bus.emit('changed', { id });
    this.sceneManager.requestRender();
  };

  add(object: SceneObject): void {
    if (this.byId.has(object.id)) {
      console.warn(`[SceneObjectRegistry] duplicate id ${object.id}`);
      return;
    }
    const stage = this.stages.getStage(object.stageId);
    if (!stage) {
      console.warn(
        `[SceneObjectRegistry] no stage "${object.stageId}" — dropping object`,
      );
      return;
    }
    stage.add(object.mesh);
    this.byId.set(object.id, object);
    let set = this.byStage.get(object.stageId);
    if (!set) {
      set = new Set();
      this.byStage.set(object.stageId, set);
    }
    set.add(object.id);

    this.bus.emit('added', { object });
    this.sceneManager.requestRender();
  }

  remove(id: string): void {
    const object = this.byId.get(id);
    if (!object) return;
    const stage = this.stages.getStage(object.stageId);
    if (stage) stage.remove(object.mesh);
    object.dispose(this.disposal);
    this.byId.delete(id);
    this.byStage.get(object.stageId)?.delete(id);
    this.bus.emit('removed', { id, stageId: object.stageId });
    this.sceneManager.requestRender();
  }

  get(id: string): SceneObject | undefined {
    return this.byId.get(id);
  }

  list(): SceneObject[] {
    return Array.from(this.byId.values());
  }

  listByStage(stageId: string): SceneObject[] {
    const ids = this.byStage.get(stageId);
    if (!ids) return [];
    const out: SceneObject[] = [];
    for (const id of ids) {
      const obj = this.byId.get(id);
      if (obj) out.push(obj);
    }
    return out;
  }

  listByCollection(stageId: string, collectionId: string): SceneObject[] {
    return this.listByStage(stageId).filter(
      (o) => o.collectionId === collectionId,
    );
  }

  countByStage(stageId: string): number {
    return this.byStage.get(stageId)?.size ?? 0;
  }

  clear(): void {
    for (const id of Array.from(this.byId.keys())) this.remove(id);
    this.bus.emit('cleared', undefined);
  }

  dispose(): void {
    this.clear();
    this.bus.clear();
  }
}
