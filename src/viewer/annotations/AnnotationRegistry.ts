import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import type { AnnotationLayer } from './AnnotationLayer';
import type { Annotation, AnnotationKind } from './Annotation';

export interface AnnotationRegistryEvents {
  added: { annotation: Annotation };
  removed: { id: string; stageId: string; kind: AnnotationKind };
  changed: { id: string };
  selected: { id: string | null };
  cleared: void;
  [key: string]: unknown;
}

/**
 * Source of truth for all annotations across all stages. Mirrors the
 * SceneObjectRegistry pattern: emits events the React layer subscribes to.
 */
export class AnnotationRegistry {
  readonly bus = new EventBus<AnnotationRegistryEvents>();
  private byId: Map<string, Annotation> = new Map();
  private byStage: Map<string, Set<string>> = new Map();
  private selectedId: string | null = null;

  constructor(
    private manager: SceneManager,
    private layer: AnnotationLayer,
    private disposal: DisposalRegistry,
  ) {}

  add(a: Annotation): void {
    if (this.byId.has(a.id)) {
      console.warn(`[AnnotationRegistry] duplicate id ${a.id}`);
      return;
    }
    const layerGroup = this.layer.getLayer(a.stageId);
    layerGroup.add(a.group);
    a.attachChangeHandler(this.onChange);
    this.byId.set(a.id, a);
    let set = this.byStage.get(a.stageId);
    if (!set) {
      set = new Set();
      this.byStage.set(a.stageId, set);
    }
    set.add(a.id);
    this.bus.emit('added', { annotation: a });
    this.manager.requestRender();
  }

  remove(id: string): void {
    const a = this.byId.get(id);
    if (!a) return;
    if (this.selectedId === id) this.select(null);
    const layerGroup = this.layer.getLayer(a.stageId);
    layerGroup.remove(a.group);
    a.dispose(this.disposal);
    this.byId.delete(id);
    this.byStage.get(a.stageId)?.delete(id);
    this.bus.emit('removed', { id, stageId: a.stageId, kind: a.kind });
    this.manager.requestRender();
  }

  get(id: string): Annotation | undefined {
    return this.byId.get(id);
  }

  list(): Annotation[] {
    return Array.from(this.byId.values());
  }

  listByStage(stageId: string): Annotation[] {
    const ids = this.byStage.get(stageId);
    if (!ids) return [];
    const out: Annotation[] = [];
    for (const id of ids) {
      const a = this.byId.get(id);
      if (a) out.push(a);
    }
    return out;
  }

  listByKind(stageId: string, kind: AnnotationKind): Annotation[] {
    return this.listByStage(stageId).filter((a) => a.kind === kind);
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

  getSelected(): Annotation | null {
    if (!this.selectedId) return null;
    return this.byId.get(this.selectedId) ?? null;
  }

  getSelectedId(): string | null {
    return this.selectedId;
  }

  clear(): void {
    for (const id of Array.from(this.byId.keys())) this.remove(id);
    this.bus.emit('cleared', undefined);
  }

  /** Hook installed on every annotation by add(). */
  private onChange = (id: string): void => {
    this.bus.emit('changed', { id });
    this.manager.requestRender();
  };

  dispose(): void {
    this.clear();
    this.bus.clear();
  }
}
