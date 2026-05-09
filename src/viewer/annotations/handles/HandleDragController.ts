import * as THREE from 'three';
import type { Annotation } from '../Annotation';
import type { ControlPoint } from './ControlPoint';
import type { ToolContext } from '../../tools/Tool';
import type { Command } from '../../history/UndoStack';
import {
  raycastSurface,
  projectOnViewPlane,
  raycastAnnotations,
} from '../../tools/pointerToWorld';

interface DragState {
  annotation: Annotation;
  pointIndex: number;
  controlPoint: ControlPoint;
  /** Position before the drag — for undo. */
  startPosition: THREE.Vector3;
  startNormal: THREE.Vector3 | null;
  startSceneObjectId: string | null;
  /** True if the cursor moved beyond the click-vs-drag threshold. */
  movedPastThreshold: boolean;
  /** Pointer position when drag started. */
  startPointerX: number;
  startPointerY: number;
}

const DRAG_THRESHOLD_PX = 3;

/**
 * Owns the drag state machine for control-point handles. Runs at the top of
 * every pointer event in the ToolManager — handle drags work even when no
 * tool is active.
 */
export class HandleDragController {
  private drag: DragState | null = null;
  private hoverHandle: ControlPoint | null = null;

  constructor(private ctx: ToolContext) {}

  isDragging(): boolean {
    return this.drag !== null;
  }

  /** Pointer hover update — highlights the handle under the cursor. */
  updateHover(): boolean {
    if (this.drag) return false;
    const hits = raycastAnnotations(this.ctx);
    let next: ControlPoint | null = null;
    for (const h of hits) {
      const cp = findControlPoint(h.object);
      if (cp) {
        next = cp;
        break;
      }
    }
    if (next === this.hoverHandle) return false;
    if (this.hoverHandle) this.hoverHandle.setHover(false);
    if (next) next.setHover(true);
    this.hoverHandle = next;
    return true;
  }

  onPointerDown(e: PointerEvent): boolean {
    if (e.button !== 0) return false;
    const hits = raycastAnnotations(this.ctx);
    for (const h of hits) {
      const cp = findControlPoint(h.object);
      if (!cp) continue;
      const annotation = this.ctx.annotations.get(cp.userData.annotationId);
      if (!annotation) continue;

      // Alt+click on a control point → delete-point hook (consumed by tools
      // that support it, e.g. SplineTool). Drag controller publishes the
      // intent via an event-style hook on userData; tools listen for it.
      if (e.altKey) {
        const handled = annotation.group.userData.onAltClickHandle as
          | undefined
          | ((pointIndex: number) => boolean);
        if (handled?.(cp.userData.pointIndex)) {
          this.ctx.manager.requestRender();
          return true;
        }
      }

      this.drag = {
        annotation,
        pointIndex: cp.userData.pointIndex,
        controlPoint: cp,
        startPosition: cp.position.clone(),
        startNormal: cp.surfaceNormal ? cp.surfaceNormal.clone() : null,
        startSceneObjectId: cp.sceneObjectId,
        movedPastThreshold: false,
        startPointerX: e.clientX,
        startPointerY: e.clientY,
      };
      // Make sure the annotation is selected.
      this.ctx.annotations.select(annotation.id);
      try {
        (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
      } catch {
        /* noop */
      }
      return true;
    }
    return false;
  }

  onPointerMove(e: PointerEvent): boolean {
    // Hover update (only when not dragging) is handled separately by updateHover.
    if (!this.drag) return false;

    if (!this.drag.movedPastThreshold) {
      const dx = e.clientX - this.drag.startPointerX;
      const dy = e.clientY - this.drag.startPointerY;
      if (dx * dx + dy * dy > DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) {
        this.drag.movedPastThreshold = true;
      }
    }

    // freeFloating handles (Note bubble anchors) always project onto the
    // view plane — they don't snap to mesh surfaces. Other handles try to
    // snap, falling back to the view plane if the cursor isn't over a mesh.
    let position: THREE.Vector3;
    let normal: THREE.Vector3 | null;
    let sceneObjectId: string | null;
    if (this.drag.controlPoint.freeFloating) {
      position = projectOnViewPlane(this.ctx, this.drag.startPosition);
      normal = null;
      sceneObjectId = null;
    } else {
      const surface = raycastSurface(this.ctx);
      if (surface) {
        position = surface.point;
        normal = surface.normal;
        sceneObjectId = surface.sceneObjectId;
      } else {
        position = projectOnViewPlane(this.ctx, this.drag.startPosition);
        normal = null;
        sceneObjectId = null;
      }
    }

    this.drag.controlPoint.setPosition(position, normal);
    this.drag.controlPoint.sceneObjectId = sceneObjectId;
    this.drag.annotation.refreshGeometry();
    this.ctx.manager.requestRender();
    return true;
  }

  onPointerUp(e: PointerEvent): boolean {
    if (!this.drag) return false;
    try {
      (e.target as Element | null)?.releasePointerCapture?.(e.pointerId);
    } catch {
      /* noop */
    }

    if (this.drag.movedPastThreshold) {
      // Push an undo command.
      const annotation = this.drag.annotation;
      const pointIndex = this.drag.pointIndex;
      const before = {
        position: this.drag.startPosition.clone(),
        normal: this.drag.startNormal ? this.drag.startNormal.clone() : null,
        sceneObjectId: this.drag.startSceneObjectId,
      };
      const after = {
        position: this.drag.controlPoint.position.clone(),
        normal: this.drag.controlPoint.surfaceNormal
          ? this.drag.controlPoint.surfaceNormal.clone()
          : null,
        sceneObjectId: this.drag.controlPoint.sceneObjectId,
      };
      const cmd: Command = {
        label: `Move ${annotation.kind} point`,
        do: () => {
          const cp = annotation.controlPoints[pointIndex];
          if (!cp) return;
          cp.setPosition(after.position, after.normal);
          cp.sceneObjectId = after.sceneObjectId;
          annotation.refreshGeometry();
          this.ctx.manager.requestRender();
        },
        undo: () => {
          const cp = annotation.controlPoints[pointIndex];
          if (!cp) return;
          cp.setPosition(before.position, before.normal);
          cp.sceneObjectId = before.sceneObjectId;
          annotation.refreshGeometry();
          this.ctx.manager.requestRender();
        },
      };
      // The drag itself already applied the new position — record without re-do.
      this.ctx.history.recordApplied(cmd);
    }

    this.drag = null;
    return true;
  }

  /**
   * Double-click on a handle re-snaps it to the surface under the cursor. Or,
   * during a drag, the next pointer-up commits the snap. Returns true if a
   * snap happened.
   */
  onDoubleClick(_e: PointerEvent): boolean {
    // If hovering a handle (not dragging), re-snap it.
    if (!this.drag && this.hoverHandle) {
      const surface = raycastSurface(this.ctx);
      if (!surface) {
        if (import.meta.env?.DEV) {
          console.warn('[HandleDrag] dblclick re-snap: no surface under cursor');
        }
        return true;
      }
      const cp = this.hoverHandle;
      const before = {
        position: cp.position.clone(),
        normal: cp.surfaceNormal ? cp.surfaceNormal.clone() : null,
        sceneObjectId: cp.sceneObjectId,
      };
      const after = {
        position: surface.point.clone(),
        normal: surface.normal.clone(),
        sceneObjectId: surface.sceneObjectId,
      };
      cp.setPosition(after.position, after.normal);
      cp.sceneObjectId = after.sceneObjectId;
      cp.flash();
      const annotation = this.ctx.annotations.get(cp.userData.annotationId);
      if (annotation) annotation.refreshGeometry();
      this.ctx.manager.requestRender();

      const pointIndex = cp.userData.pointIndex;
      const annotationId = cp.userData.annotationId;
      const ctx = this.ctx;
      ctx.history.recordApplied({
        label: 'Re-snap handle',
        do: () => {
          const a = ctx.annotations.get(annotationId);
          const point = a?.controlPoints[pointIndex];
          if (!point) return;
          point.setPosition(after.position, after.normal);
          point.sceneObjectId = after.sceneObjectId;
          a?.refreshGeometry();
          ctx.manager.requestRender();
        },
        undo: () => {
          const a = ctx.annotations.get(annotationId);
          const point = a?.controlPoints[pointIndex];
          if (!point) return;
          point.setPosition(before.position, before.normal);
          point.sceneObjectId = before.sceneObjectId;
          a?.refreshGeometry();
          ctx.manager.requestRender();
        },
      });
      return true;
    }
    return false;
  }

  cancel(): void {
    if (!this.drag) return;
    // Restore start position.
    this.drag.controlPoint.setPosition(
      this.drag.startPosition,
      this.drag.startNormal,
    );
    this.drag.controlPoint.sceneObjectId = this.drag.startSceneObjectId;
    this.drag.annotation.refreshGeometry();
    this.ctx.manager.requestRender();
    this.drag = null;
  }
}

/**
 * Walk up the parent chain looking for a ControlPoint marker.
 */
function findControlPoint(obj: THREE.Object3D | null): ControlPoint | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.kind === 'controlPoint') {
      return cur as ControlPoint;
    }
    cur = cur.parent;
  }
  return null;
}
