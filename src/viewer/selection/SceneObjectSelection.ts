import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import type { SceneObject } from '../scene/SceneObject';
import { SelectionHighlight } from './SelectionHighlight';

export interface SceneObjectSelectionEvents {
  changed: { id: string | null };
  [key: string]: unknown;
}

/**
 * Active selection model for loaded SceneObjects. Mutually exclusive with
 * annotation selection — when a mesh is selected, any annotation selection
 * is cleared by the ToolManager's selection-precedence logic.
 */
export class SceneObjectSelection {
  readonly bus = new EventBus<SceneObjectSelectionEvents>();
  private readonly highlight: SelectionHighlight;
  private selectedId: string | null = null;
  private offRemoved: (() => void) | null = null;

  constructor(
    private sceneObjects: SceneObjectRegistry,
    private manager: SceneManager,
  ) {
    this.highlight = new SelectionHighlight(manager.registry);
    // Auto-clear selection if the selected object is removed.
    this.offRemoved = sceneObjects.bus.on('removed', (e) => {
      if (this.selectedId === e.id) this.select(null);
    });
  }

  select(id: string | null): void {
    if (id === this.selectedId) return;
    this.selectedId = id;
    if (id) {
      const obj = this.sceneObjects.get(id);
      if (obj) {
        this.highlight.show(obj.mesh);
      } else {
        this.selectedId = null;
        this.highlight.hide();
      }
    } else {
      this.highlight.hide();
    }
    this.bus.emit('changed', { id: this.selectedId });
    this.manager.requestRender();
  }

  get(): SceneObject | null {
    if (!this.selectedId) return null;
    return this.sceneObjects.get(this.selectedId) ?? null;
  }

  getId(): string | null {
    return this.selectedId;
  }

  /** Re-apply the highlight visual — call after selected object's geometry changes. */
  refresh(): void {
    if (this.selectedId) {
      const obj = this.sceneObjects.get(this.selectedId);
      if (obj) this.highlight.show(obj.mesh);
    }
  }

  dispose(): void {
    this.offRemoved?.();
    this.offRemoved = null;
    this.highlight.dispose();
    this.bus.clear();
    this.selectedId = null;
  }
}
