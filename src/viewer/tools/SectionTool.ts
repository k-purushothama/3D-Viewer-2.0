import { nanoid } from 'nanoid';
import type { Tool, ToolContext, ToolId } from './Tool';
import type { Command } from '../history/UndoStack';
import { Section, type SectionScope, type SectionSide } from '../sections/Section';

export interface SectionToolEvents {
  state: {
    selectedPlaneId: string | null;
    side: SectionSide;
    scope: 'stage' | 'selected';
    offset: number;
    canApply: boolean;
  };
}

/**
 * Configures and applies a non-destructive clipping section.
 *
 * Live preview: while a plane is chosen and the tool is active, the chosen
 * plane is treated as a temporary section that participates in clipping.
 * Apply commits as a real Section in the registry.
 */
export class SectionTool implements Tool {
  readonly id: ToolId = 'section';

  private ctx!: ToolContext;
  private selectedPlaneId: string | null = null;
  private side: SectionSide = 'positive';
  private scope: 'stage' | 'selected' = 'stage';
  private offset = 0;
  private previewSection: Section | null = null;
  private listeners = new Set<(s: SectionToolEvents['state']) => void>();
  private offPlaneRemoved: (() => void) | null = null;
  private offPlaneSelected: (() => void) | null = null;

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
    this.selectedPlaneId = ctx.planes.getSelectedId();
    this.refreshPreview();
    this.offPlaneRemoved = ctx.planes.bus.on('removed', (e) => {
      if (this.selectedPlaneId === e.id) {
        this.selectedPlaneId = null;
        this.refreshPreview();
        this.notify();
      }
    });
    this.offPlaneSelected = ctx.planes.bus.on('selected', (e) => {
      if (e.id) this.setPlane(e.id);
    });
    this.notify();
  }

  deactivate(): void {
    this.offPlaneRemoved?.();
    this.offPlaneSelected?.();
    this.offPlaneRemoved = null;
    this.offPlaneSelected = null;
    this.removePreview();
    this.notify();
  }

  setPlane(id: string | null): void {
    this.selectedPlaneId = id;
    this.refreshPreview();
    this.notify();
  }

  setSide(side: SectionSide): void {
    this.side = side;
    // Mutate the live preview in place instead of tearing it down and
    // rebuilding it. A rebuild runs two full clipping recomputes (one on
    // remove, one on add) plus a section-cap rebuild per call — fine for a
    // one-off, but when the offset slider streams changes on every pointer
    // move that synchronous churn makes the thumb stutter behind the cursor.
    if (this.previewSection) this.previewSection.setSide(side);
    else this.refreshPreview();
    this.notify();
  }

  setScope(scope: 'stage' | 'selected'): void {
    this.scope = scope;
    if (this.previewSection) this.previewSection.setScope(this.computeScope());
    else this.refreshPreview();
    this.notify();
  }

  setOffset(offset: number): void {
    this.offset = offset;
    // In-place update — see setSide() for why we avoid refreshPreview() here.
    if (this.previewSection) this.previewSection.setOffset(offset);
    else this.refreshPreview();
    this.notify();
  }

  apply(): boolean {
    const ctx = this.ctx;
    if (!this.selectedPlaneId) return false;
    const stage = ctx.stages.getActive();
    if (!stage) return false;
    const id = nanoid(10);
    const sectionScope: SectionScope = this.computeScope();
    const section = new Section({
      id,
      stageId: stage.id,
      planeId: this.selectedPlaneId,
      side: this.side,
      scope: sectionScope,
      enabled: true,
      offset: this.offset,
    });

    // Drop the preview before adding the real section so we don't double-clip.
    this.removePreview();
    ctx.sections.add(section);

    const cmd: Command = {
      label: 'Add section',
      do: () => {
        if (!ctx.sections.get(id)) ctx.sections.add(section);
      },
      undo: () => {
        ctx.sections.remove(id);
      },
    };
    ctx.history.recordApplied(cmd);
    return true;
  }

  onState(fn: (s: SectionToolEvents['state']) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getState(): SectionToolEvents['state'] {
    return {
      selectedPlaneId: this.selectedPlaneId,
      side: this.side,
      scope: this.scope,
      offset: this.offset,
      canApply: !!this.selectedPlaneId,
    };
  }

  // ---- Tool stubs ----
  onPointerMove(_e: PointerEvent): boolean {
    return false;
  }
  onClick(_e: PointerEvent): boolean {
    return false;
  }
  onPointerUp(_e: PointerEvent): boolean {
    return false;
  }
  onDoubleClick(_e: PointerEvent): boolean {
    return false;
  }
  onKeyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Enter') return this.apply();
    return false;
  }

  // ---- Internals ----
  private notify(): void {
    const state: SectionToolEvents['state'] = {
      selectedPlaneId: this.selectedPlaneId,
      side: this.side,
      scope: this.scope,
      offset: this.offset,
      canApply: !!this.selectedPlaneId,
    };
    for (const fn of this.listeners) fn(state);
  }

  /** Resolve the current scope picker into a concrete SectionScope. */
  private computeScope(): SectionScope {
    if (this.scope === 'stage') return 'stage';
    const selId = this.ctx.selection.getId();
    return { objectIds: selId ? [selId] : [] };
  }

  private refreshPreview(): void {
    this.removePreview();
    if (!this.selectedPlaneId) return;
    const stage = this.ctx.stages.getActive();
    if (!stage) return;
    const sectionScope: SectionScope = this.computeScope();
    const preview = new Section({
      id: '__preview',
      stageId: stage.id,
      planeId: this.selectedPlaneId,
      side: this.side,
      scope: sectionScope,
      enabled: true,
      offset: this.offset,
    });
    this.ctx.sections.add(preview);
    this.previewSection = preview;
  }

  private removePreview(): void {
    if (!this.previewSection) return;
    this.ctx.sections.remove(this.previewSection.id);
    this.previewSection = null;
  }
}
