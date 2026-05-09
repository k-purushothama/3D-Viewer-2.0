import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import type { PlaneLayer } from './PlaneLayer';
import type { Plane } from './Plane';

export interface PlaneRegistryEvents {
  added: { plane: Plane };
  removed: { id: string; stageId: string };
  changed: { id: string };
  selected: { id: string | null };
  cleared: void;
  [key: string]: unknown;
}

export class PlaneRegistry {
  readonly bus = new EventBus<PlaneRegistryEvents>();
  private byId: Map<string, Plane> = new Map();
  private byStage: Map<string, Set<string>> = new Map();
  private selectedId: string | null = null;

  constructor(
    private manager: SceneManager,
    private layer: PlaneLayer,
    private disposal: DisposalRegistry,
  ) {}

  add(plane: Plane): void {
    if (this.byId.has(plane.id)) {
      console.warn(`[PlaneRegistry] duplicate id ${plane.id}`);
      return;
    }
    this.layer.getLayer(plane.stageId).add(plane.visual.group);
    plane.attachChangeHandler(this.onChange);
    this.byId.set(plane.id, plane);
    let set = this.byStage.get(plane.stageId);
    if (!set) {
      set = new Set();
      this.byStage.set(plane.stageId, set);
    }
    set.add(plane.id);
    this.bus.emit('added', { plane });
    this.manager.requestRender();
  }

  remove(id: string): void {
    const plane = this.byId.get(id);
    if (!plane) return;
    if (this.selectedId === id) this.select(null);
    this.layer.getLayer(plane.stageId).remove(plane.visual.group);
    plane.dispose(this.disposal);
    this.byId.delete(id);
    this.byStage.get(plane.stageId)?.delete(id);
    this.bus.emit('removed', { id, stageId: plane.stageId });
    this.manager.requestRender();
  }

  get(id: string): Plane | undefined {
    return this.byId.get(id);
  }

  list(): Plane[] {
    return Array.from(this.byId.values());
  }

  listByStage(stageId: string): Plane[] {
    const ids = this.byStage.get(stageId);
    if (!ids) return [];
    const out: Plane[] = [];
    for (const id of ids) {
      const p = this.byId.get(id);
      if (p) out.push(p);
    }
    return out;
  }

  select(id: string | null): void {
    if (this.selectedId === id) return;
    if (this.selectedId) {
      const prev = this.byId.get(this.selectedId);
      prev?.setSelected(false);
    }
    this.selectedId = id;
    if (id) {
      const next = this.byId.get(id);
      next?.setSelected(true);
    }
    this.bus.emit('selected', { id });
    this.manager.requestRender();
  }

  getSelected(): Plane | null {
    return this.selectedId ? this.byId.get(this.selectedId) ?? null : null;
  }

  getSelectedId(): string | null {
    return this.selectedId;
  }

  clear(): void {
    for (const id of Array.from(this.byId.keys())) this.remove(id);
    this.bus.emit('cleared', undefined);
  }

  private onChange = (id: string): void => {
    this.bus.emit('changed', { id });
    this.manager.requestRender();
  };

  dispose(): void {
    this.clear();
    this.bus.clear();
  }
}
