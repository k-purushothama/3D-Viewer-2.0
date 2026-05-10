import * as THREE from 'three';
import type { Tool, ToolContext, ToolEvents, ToolId } from './Tool';
import { HandleDragController } from '../annotations/handles/HandleDragController';
import { raycastAnnotations } from './pointerToWorld';
import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { StageRegistry } from '../stages/StageRegistry';
import type { AnnotationRegistry } from '../annotations/AnnotationRegistry';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import type { SceneObjectSelection } from '../selection/SceneObjectSelection';
import type { PlaneRegistry } from '../geometry/PlaneRegistry';
import type { SectionRegistry } from '../sections/SectionRegistry';
import type { UndoStack } from '../history/UndoStack';

/**
 * Single-active-tool state machine. Owns canvas DOM listeners and dispatches:
 *   1. HandleDragController — handles take effect immediately on pointerdown
 *   2. Confirmed clicks (no drag) → annotation selection or active tool
 *   3. Drags pass through to TrackballControls so the user can rotate the
 *      camera even when a tool is active
 *
 * Capture-phase listeners + selective stopImmediatePropagation lets us
 * coexist with TrackballControls' bubble-phase listeners.
 */
const CLICK_DRAG_THRESHOLD_PX = 4;

interface PendingClick {
  startX: number;
  startY: number;
  didDrag: boolean;
  /** click count from PointerEvent.detail at pointerdown time */
  detail: number;
}

export class ToolManager {
  readonly bus = new EventBus<ToolEvents>();
  private active: Tool | null = null;
  private activeId: ToolId = 'none';
  private ctx: ToolContext;
  private dragController: HandleDragController;
  private canvas: HTMLCanvasElement | null = null;
  private listenersAttached = false;
  private offStageChange: (() => void) | null = null;
  private pendingClick: PendingClick | null = null;

  constructor(deps: {
    manager: SceneManager;
    stages: StageRegistry;
    annotations: AnnotationRegistry;
    sceneObjects: SceneObjectRegistry;
    selection: SceneObjectSelection;
    planes: PlaneRegistry;
    sections: SectionRegistry;
    history: UndoStack;
  }) {
    this.ctx = {
      manager: deps.manager,
      stages: deps.stages,
      annotations: deps.annotations,
      sceneObjects: deps.sceneObjects,
      selection: deps.selection,
      planes: deps.planes,
      sections: deps.sections,
      raycaster: new THREE.Raycaster(),
      pointer: new THREE.Vector2(),
      history: deps.history,
      bus: this.bus,
    };
    this.dragController = new HandleDragController(this.ctx);
  }

  attach(canvas: HTMLCanvasElement): void {
    if (this.listenersAttached) return;
    this.canvas = canvas;
    canvas.addEventListener('pointermove', this.onPointerMove, { capture: true });
    canvas.addEventListener('pointerdown', this.onPointerDown, { capture: true });
    canvas.addEventListener('pointerup', this.onPointerUp, { capture: true });
    canvas.addEventListener('dblclick', this.onDoubleClick, { capture: true });
    canvas.addEventListener('contextmenu', this.onContextMenu, { capture: true });
    window.addEventListener('keydown', this.onKeyDown);

    this.offStageChange = this.ctx.manager.bus.on('stageChange', () => {
      this.handleStageChange();
    });
    this.listenersAttached = true;
  }

  detach(): void {
    if (!this.listenersAttached || !this.canvas) return;
    this.canvas.removeEventListener('pointermove', this.onPointerMove, { capture: true });
    this.canvas.removeEventListener('pointerdown', this.onPointerDown, { capture: true });
    this.canvas.removeEventListener('pointerup', this.onPointerUp, { capture: true });
    this.canvas.removeEventListener('dblclick', this.onDoubleClick, { capture: true });
    this.canvas.removeEventListener('contextmenu', this.onContextMenu, { capture: true });
    window.removeEventListener('keydown', this.onKeyDown);
    this.offStageChange?.();
    this.offStageChange = null;
    this.listenersAttached = false;
    this.canvas = null;
  }

  setActive(tool: Tool | null): void {
    const previous = this.activeId;
    if (this.active) {
      this.active.deactivate();
    }
    this.active = tool;
    this.activeId = tool ? tool.id : 'none';
    if (tool) tool.activate(this.ctx);
    this.bus.emit('toolChange', { previous, current: this.activeId });
    this.ctx.manager.requestRender();
  }

  getActive(): Tool | null {
    return this.active;
  }

  getActiveId(): ToolId {
    return this.activeId;
  }

  private handleStageChange(): void {
    this.dragController.cancel();
    this.pendingClick = null;
    if (this.active) {
      const tool = this.active;
      tool.deactivate();
      tool.activate(this.ctx);
    }
    // Clear all selections — they belonged to the previous stage.
    this.ctx.annotations.select(null);
    this.ctx.selection.select(null);
    this.ctx.planes.select(null);
  }

  // --------------------------------------------------------------------
  //   Pointer handling
  // --------------------------------------------------------------------

  private updatePointerNDC(e: PointerEvent): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.ctx.pointer.set(x, y);
    this.ctx.raycaster.setFromCamera(
      this.ctx.pointer,
      this.ctx.manager.camera.activeCamera,
    );
  }

  private onPointerMove = (e: PointerEvent): void => {
    this.updatePointerNDC(e);

    // Track click-vs-drag for any pending pointerdown.
    if (this.pendingClick) {
      const dx = e.clientX - this.pendingClick.startX;
      const dy = e.clientY - this.pendingClick.startY;
      if (
        dx * dx + dy * dy >
        CLICK_DRAG_THRESHOLD_PX * CLICK_DRAG_THRESHOLD_PX
      ) {
        this.pendingClick.didDrag = true;
      }
    }

    if (this.dragController.onPointerMove(e)) {
      e.stopImmediatePropagation();
      return;
    }

    if (this.dragController.updateHover()) {
      this.ctx.manager.requestRender();
    }

    this.active?.onPointerMove(e);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.updatePointerNDC(e);

    // 1. Drag start on a handle? Consume immediately.
    if (this.dragController.onPointerDown(e)) {
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }

    // 2. Track potential click. We DO NOT stop propagation here — letting
    //    TrackballControls receive the pointerdown means left-click-drag
    //    still rotates the camera even when a tool is active. We resolve
    //    placement vs. rotation in onPointerUp based on movement distance.
    if (e.button === 0 && !e.ctrlKey && !e.metaKey) {
      this.pendingClick = {
        startX: e.clientX,
        startY: e.clientY,
        didDrag: false,
        detail: e.detail,
      };
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.updatePointerNDC(e);

    // NOTE: pointerup is intentionally NEVER stopped — TrackballControls
    // needs to see it to clean up its internal "rotating/panning/zooming"
    // state. We only consumed pointerdown for handle drags (which means
    // TrackballControls never started in the first place); for click
    // candidates we let its rotation start with zero distance, and the
    // pointerup tells it to end with zero distance. If we stop pointerup,
    // TrackballControls thinks the button is still held and every later
    // pointermove rotates the camera.

    // 1. Drag controller end.
    if (this.dragController.onPointerUp(e)) {
      this.pendingClick = null;
      return;
    }

    // 2. Resolve pending click.
    const click = this.pendingClick;
    this.pendingClick = null;

    if (click && !click.didDrag && e.button === 0) {
      // Confirmed click. Selection precedence:
      //   1. Annotation visual (line/label/arc/note pin)
      //   2. Plane visual (quad / outline)
      //   3. Loaded SceneObject mesh
      //   4. Active tool placement
      //   5. Empty space → deselect everything
      if (!e.shiftKey && !e.altKey) {
        // 1. Annotation hit
        const annHits = raycastAnnotations(this.ctx);
        for (const h of annHits) {
          let cur: THREE.Object3D | null = h.object;
          while (cur) {
            const aid = cur.userData?.annotationId;
            if (typeof aid === 'string') {
              this.ctx.annotations.select(aid);
              this.ctx.selection.select(null);
              this.ctx.planes.select(null);
              return;
            }
            cur = cur.parent;
          }
        }

        // 2 + 3. Walk all visible hits and pick the FIRST that matches a
        // plane or a mesh. Annotations were already filtered out above;
        // planes are tagged userData.kind === 'plane' on a group inside the
        // active stage's plane layer. Meshes live under worldRoot.
        const targets: THREE.Object3D[] = [
          this.ctx.stages.worldRoot,
        ];
        for (const child of this.ctx.manager.scene.children) {
          if (child.userData?.planeLayer && child.visible) targets.push(child);
        }
        const stageHits = this.ctx.raycaster.intersectObjects(targets, true);
        for (const h of stageHits) {
          // Skip anything tagged 'skip' for tool raycasts.
          let cur: THREE.Object3D | null = h.object;
          let skip = false;
          let planeGroup: THREE.Object3D | null = null;
          let sceneObjectId: string | null = null;
          while (cur) {
            if (cur.userData?.toolRaycast === 'skip') {
              skip = true;
              break;
            }
            if (cur.userData?.kind === 'plane' && cur.userData?.annotationId === undefined) {
              planeGroup = cur;
            }
            if (typeof cur.userData?.sceneObjectId === 'string') {
              sceneObjectId = cur.userData.sceneObjectId;
            }
            cur = cur.parent;
          }
          if (skip) continue;

          // Plane hit → select plane
          if (planeGroup) {
            for (const p of this.ctx.planes.list()) {
              if (p.visual.group === planeGroup) {
                this.ctx.planes.select(p.id);
                this.ctx.selection.select(null);
                this.ctx.annotations.select(null);
                return;
              }
            }
          }

          // Mesh hit → select SceneObject
          if (sceneObjectId) {
            this.ctx.selection.select(sceneObjectId);
            this.ctx.annotations.select(null);
            this.ctx.planes.select(null);
            // Also let the active tool see the click (MirrorTool / BooleanTool
            // update their overlay state when selection changes).
            this.active?.onClick(e);
            return;
          }
        }
      }

      // 4. Active tool placement (no mesh hit was picked above).
      if (this.active) {
        const consumed = this.active.onClick(e);
        if (consumed) return;
      }

      // 5. Empty space — clear all selections.
      if (
        this.ctx.annotations.getSelectedId() ||
        this.ctx.selection.getId() ||
        this.ctx.planes.getSelectedId()
      ) {
        this.ctx.annotations.select(null);
        this.ctx.selection.select(null);
        this.ctx.planes.select(null);
      }
    }

    this.active?.onPointerUp(e);
  };

  private onDoubleClick = (e: PointerEvent): void => {
    this.updatePointerNDC(e);
    if (this.dragController.onDoubleClick(e)) {
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    if (this.active?.onDoubleClick(e)) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    // Right-click is reserved for camera pan; never show the browser menu.
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    // Delete / Backspace removes the selected annotation.
    if (e.key === 'Delete' || e.key === 'Backspace') {
      const selected = this.ctx.annotations.getSelected();
      if (selected) {
        this.ctx.annotations.remove(selected.id);
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
    }

    // Escape: cancel any draft, cancel any drag, clear selection, AND
    // deactivate the active tool — a single "get me out of everything" key.
    if (e.key === 'Escape') {
      let consumed = false;

      // Let the active tool cancel its draft (it returns true if it had one).
      if (this.active?.onKeyDown(e)) {
        consumed = true;
      }

      if (this.dragController.isDragging()) {
        this.dragController.cancel();
        consumed = true;
      }

      if (
        this.ctx.annotations.getSelectedId() ||
        this.ctx.selection.getId() ||
        this.ctx.planes.getSelectedId()
      ) {
        this.ctx.annotations.select(null);
        this.ctx.selection.select(null);
        this.ctx.planes.select(null);
        consumed = true;
      }

      // Always deactivate the tool on Esc — exits "edit mode".
      if (this.active) {
        this.setActive(null);
        consumed = true;
      }

      if (consumed) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
    }

    // Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z (or Cmd/Ctrl+Y).
    const meta = e.ctrlKey || e.metaKey;
    if (meta && (e.key === 'z' || e.key === 'Z')) {
      if (e.shiftKey) this.ctx.history.redo();
      else this.ctx.history.undo();
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    if (meta && (e.key === 'y' || e.key === 'Y')) {
      this.ctx.history.redo();
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }

    this.active?.onKeyDown(e);
  };

  dispose(): void {
    this.detach();
    if (this.active) this.active.deactivate();
    this.active = null;
    this.bus.clear();
  }
}
