import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import type { SceneObject } from '../scene/SceneObject';
import { SelectionHighlight } from './SelectionHighlight';

export interface SceneObjectSelectionEvents {
  /** `id` is the primary (last-picked) selection; `ids` is the full set. */
  changed: { id: string | null; ids: string[] };
  [key: string]: unknown;
}

/**
 * Active selection model for loaded SceneObjects. Supports a multi-selection
 * (Ctrl/Cmd-click to toggle, Shift-click to add) for visual highlighting and
 * sidebar reflection. The "primary" selection — the last object picked — is
 * what single-object consumers (TransformTool, tool panels) read via
 * {@link getId}.
 *
 * Mutually exclusive with annotation/plane selection — the ToolManager clears
 * those when a mesh is selected.
 */
export class SceneObjectSelection {
  readonly bus = new EventBus<SceneObjectSelectionEvents>();
  private readonly highlight: SelectionHighlight;
  /** Ordered selection; the last entry is the primary. */
  private selectedIds: string[] = [];
  private offRemoved: (() => void) | null = null;

  constructor(
    private sceneObjects: SceneObjectRegistry,
    private manager: SceneManager,
  ) {
    this.highlight = new SelectionHighlight(manager.registry);
    // Auto-drop a removed object from the selection.
    this.offRemoved = sceneObjects.bus.on('removed', (e) => {
      if (this.selectedIds.includes(e.id)) {
        this.selectedIds = this.selectedIds.filter((id) => id !== e.id);
        this.syncHighlight();
        this.emitChanged();
        this.manager.requestRender();
      }
    });
  }

  /** Replace the selection with a single object (or clear when null). */
  select(id: string | null): void {
    const next = id && this.sceneObjects.get(id) ? [id] : [];
    if (sameSet(next, this.selectedIds)) return;
    this.selectedIds = next;
    this.syncHighlight();
    this.emitChanged();
    this.manager.requestRender();
  }

  /** Add the object to the selection if absent, otherwise remove it. */
  toggle(id: string): void {
    if (!this.sceneObjects.get(id)) return;
    const idx = this.selectedIds.indexOf(id);
    if (idx >= 0) this.selectedIds.splice(idx, 1);
    else this.selectedIds.push(id);
    this.syncHighlight();
    this.emitChanged();
    this.manager.requestRender();
  }

  /** Add the object to the selection (no-op if already selected). */
  add(id: string): void {
    if (!this.sceneObjects.get(id) || this.selectedIds.includes(id)) return;
    this.selectedIds.push(id);
    this.syncHighlight();
    this.emitChanged();
    this.manager.requestRender();
  }

  /** Primary (last-picked) selected object, or null. */
  get(): SceneObject | null {
    const id = this.getId();
    return id ? this.sceneObjects.get(id) ?? null : null;
  }

  getId(): string | null {
    return this.selectedIds.length
      ? this.selectedIds[this.selectedIds.length - 1]!
      : null;
  }

  /** Full selection, in pick order. */
  getIds(): string[] {
    return this.selectedIds.slice();
  }

  isSelected(id: string): boolean {
    return this.selectedIds.includes(id);
  }

  /** Re-apply the highlight visuals — call after a selected object's geometry changes. */
  refresh(): void {
    this.syncHighlight();
  }

  private syncHighlight(): void {
    const meshes = this.selectedIds
      .map((id) => this.sceneObjects.get(id)?.mesh)
      .filter((m): m is NonNullable<typeof m> => !!m);
    this.highlight.setTargets(meshes);
  }

  private emitChanged(): void {
    this.bus.emit('changed', { id: this.getId(), ids: this.getIds() });
  }

  dispose(): void {
    this.offRemoved?.();
    this.offRemoved = null;
    this.highlight.dispose();
    this.bus.clear();
    this.selectedIds = [];
  }
}

/** Order-insensitive set equality for two id arrays. */
function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(b);
  return a.every((id) => set.has(id));
}
