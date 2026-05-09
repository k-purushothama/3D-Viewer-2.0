import * as THREE from 'three';
import { nanoid } from 'nanoid';
import type { Tool, ToolContext, ToolId } from './Tool';
import { raycastSurface } from './pointerToWorld';
import { NoteAnnotation } from '../annotations/kinds/NoteAnnotation';
import type { Command } from '../history/UndoStack';

/**
 * Single-click placement: drops a pin on the cursor's surface hit and opens
 * an inline editable bubble. Doesn't extend MeasurementTool — the lifecycle
 * differs (one click → annotation immediately exists; user types text into
 * the bubble; commit/cancel via Enter/Esc within the bubble).
 */
export class Note3DTool implements Tool {
  readonly id: ToolId = 'note3d';

  private ctx!: ToolContext;
  private pendingId: string | null = null;

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
  }

  deactivate(): void {
    this.cancelPending();
  }

  private cancelPending(): void {
    if (!this.pendingId) return;
    this.ctx.annotations.remove(this.pendingId);
    this.pendingId = null;
    this.ctx.manager.requestRender();
  }

  onPointerMove(_e: PointerEvent): boolean {
    return false;
  }

  onClick(e: PointerEvent): boolean {
    if (e.button !== 0) return false;
    if (this.pendingId) {
      // Bubble is editing — swallow clicks elsewhere so the camera doesn't
      // start rotating mid-type. The bubble commits via Enter / blur.
      return true;
    }

    const surface = raycastSurface(this.ctx);
    if (!surface) return false;

    const stage = this.ctx.stages.getActive();
    if (!stage) return false;

    const id = nanoid(10);
    const stageId = stage.id;
    const annotations = this.ctx.annotations;
    const ctx = this.ctx;
    let committed = false;

    let resolution = new THREE.Vector2();
    ctx.manager.renderer.getSize(resolution);

    const note = new NoteAnnotation({
      id,
      kind: 'note3d',
      stageId,
      createdAt: Date.now(),
      position: surface.point,
      normal: surface.normal,
      sceneObjectId: surface.sceneObjectId,
      text: '',
      startEditing: true,
      resolution,
      disposal: ctx.manager.registry,
    });

    // Hook commit/cancel from the bubble onto the tool's pending state.
    // We override the bubble's commit/cancel by delegating through the
    // annotation's emitChange hook + a one-shot listener on the registry.
    const finalize = (text: string) => {
      if (committed) return;
      committed = true;
      note.setText(text);
      this.pendingId = null;

      const cmd: Command = {
        label: 'Add note',
        do: () => {
          if (!annotations.get(id)) {
            annotations.add(note);
          }
          ctx.manager.requestRender();
        },
        undo: () => {
          annotations.remove(id);
          ctx.manager.requestRender();
        },
      };
      ctx.history.recordApplied(cmd);
    };

    // Patch bubble handlers so they trigger our finalize logic in addition to
    // the annotation's own setText / emitChange.
    // The makeNoteBubble hooks live inside NoteAnnotation; override via the
    // public API: listen to the registry's `changed` event for this id.
    const off = annotations.bus.on('changed', (ev) => {
      if (ev.id !== id) return;
      // We don't have a direct cancel signal — but if the user presses Esc
      // in the bubble, the note text becomes '' and we treat that as cancel.
      // Otherwise commit.
      const a = annotations.get(id);
      if (!a) {
        off();
        return;
      }
      // First mutation after creation → commit (Enter pressed).
      if (!committed && note.text.length > 0) {
        finalize(note.text);
        off();
      }
    });

    annotations.add(note);
    annotations.select(id);
    this.pendingId = id;
    ctx.manager.requestRender();
    return true;
  }

  onPointerUp(_e: PointerEvent): boolean {
    return false;
  }

  onDoubleClick(_e: PointerEvent): boolean {
    return false;
  }

  onKeyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.pendingId) {
      this.cancelPending();
      return true;
    }
    return false;
  }
}
