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
 * True only if `obj` and every ancestor up to the scene root are visible.
 * Three.js raycasting does NOT skip `visible === false` objects, so picking
 * must filter hits explicitly — otherwise an object hidden by the active
 * stage's configuration (or a sidebar hide) stays clickable in the empty
 * space where it used to be.
 */
function isFullyVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.visible === false) return false;
    cur = cur.parent;
  }
  return true;
}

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

/** Tools whose primary interaction is "click somewhere on a surface" — they
 * should land on planes too, not have the plane intercepted as a selection. */
function isPointPlacementTool(id: ToolId): boolean {
  return id === 'distance' || id === 'angle' || id === 'spline' || id === 'note3d';
}

function isArrowKey(key: string): boolean {
  return (
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown'
  );
}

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
    // `dblclick` fires a MouseEvent; our tool interface uses PointerEvent
    // (PointerEvent extends MouseEvent, so the runtime shape is compatible).
    // Cast to EventListener so the addEventListener overload resolves.
    canvas.addEventListener('dblclick', this.onDoubleClick as EventListener, { capture: true });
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
    this.canvas.removeEventListener('dblclick', this.onDoubleClick as EventListener, { capture: true });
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
    //    Ctrl/Cmd/Shift are allowed through so they can drive multi-selection
    //    on click (a ctrl-drag still rotates the camera — didDrag suppresses
    //    the selection).
    if (e.button === 0) {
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
      // Ctrl/Cmd/Shift add to (toggle) the object multi-selection instead of
      // replacing it; a plain click replaces.
      const additive = e.ctrlKey || e.metaKey || e.shiftKey;
      if (!e.altKey) {
        // 1. Annotation hit
        const annHits = raycastAnnotations(this.ctx);
        for (const h of annHits) {
          if (!isFullyVisible(h.object)) continue;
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
          // Skip hits on hidden geometry — a mesh hidden by the active stage's
          // config (or a sidebar hide) must not be selectable in the gap where
          // it used to be.
          if (!isFullyVisible(h.object)) continue;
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

          // Plane hit. If a tool wants to place a point ON the plane (e.g.
          // measurement tools accept plane surfaces), let it consume the
          // click first; otherwise treat it as a plane selection.
          if (planeGroup) {
            const toolWantsPlanePoint = isPointPlacementTool(this.activeId);
            if (toolWantsPlanePoint && this.active) {
              const consumed = this.active.onClick(e);
              if (consumed) return;
            }
            for (const p of this.ctx.planes.list()) {
              if (p.visual.group === planeGroup) {
                this.ctx.planes.select(p.id);
                this.ctx.selection.select(null);
                this.ctx.annotations.select(null);
                return;
              }
            }
          }

          // Mesh hit → select SceneObject (additive toggles into the set).
          if (sceneObjectId) {
            if (additive) this.ctx.selection.toggle(sceneObjectId);
            else this.ctx.selection.select(sceneObjectId);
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

      // 5. Empty space — clear all selections. A modifier-click on empty space
      // is a no-op so it doesn't wipe an in-progress multi-selection.
      if (
        !additive &&
        (this.ctx.annotations.getSelectedId() ||
          this.ctx.selection.getId() ||
          this.ctx.planes.getSelectedId())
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

    // Shift+Arrow orbits the camera around the current controls target:
    //   Shift+Left/Right  → yaw around the camera's up axis
    //   Shift+Up/Down     → pitch around the camera's right axis
    // Adding Ctrl bumps the increment to 45°. The objects in the scene are
    // not rotated — only the view changes.
    if (e.shiftKey && isArrowKey(e.key)) {
      if (this.applyArrowOrbit(e)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
    }

    this.active?.onKeyDown(e);
  };

  /**
   * Orbit the camera around the controls' target by `step` around an axis
   * derived from the arrow key. View-only — no object is touched.
   */
  private applyArrowOrbit(e: KeyboardEvent): boolean {
    const stepDeg = e.ctrlKey || e.metaKey ? 45 : 5;
    const stepRad = THREE.MathUtils.degToRad(stepDeg);
    const cam = this.ctx.manager.camera.activeCamera;
    const controls = this.ctx.manager.camera.controls;

    // Camera's local axes in world space. Forward = (target - position).
    const forward = new THREE.Vector3()
      .subVectors(controls.target, cam.position)
      .normalize();
    const upWorld = cam.up.clone().normalize();
    const right = new THREE.Vector3().crossVectors(forward, upWorld).normalize();

    let axis: THREE.Vector3;
    let sign: number;
    switch (e.key) {
      case 'ArrowLeft':
        axis = upWorld;
        sign = 1;
        break;
      case 'ArrowRight':
        axis = upWorld;
        sign = -1;
        break;
      case 'ArrowUp':
        axis = right;
        sign = -1;
        break;
      case 'ArrowDown':
        axis = right;
        sign = 1;
        break;
      default:
        return false;
    }

    // Rotate the eye vector (target → camera) around the axis through target.
    const offset = new THREE.Vector3().subVectors(cam.position, controls.target);
    offset.applyAxisAngle(axis, sign * stepRad);
    cam.position.copy(controls.target).add(offset);
    // For pitch, the up vector also rotates so subsequent yaws stay sensible.
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      cam.up.applyAxisAngle(axis, sign * stepRad).normalize();
    }
    cam.lookAt(controls.target);
    // Drop any residual TrackballControls momentum so the keyboard orbit
    // doesn't drift after we externally jump the camera. Same fix as the
    // anatomical-view-button path.
    const cc = controls as unknown as Record<string, unknown>;
    const snap = (aKey: string, bKey: string) => {
      const a = cc[aKey] as THREE.Vector2 | undefined;
      const b = cc[bKey] as THREE.Vector2 | undefined;
      if (a && b && typeof a.copy === 'function') b.copy(a);
    };
    snap('_movePrev', '_moveCurr');
    snap('_zoomStart', '_zoomEnd');
    snap('_panStart', '_panEnd');
    controls.update();
    this.ctx.manager.requestRender();
    return true;
  }

  dispose(): void {
    this.detach();
    if (this.active) this.active.deactivate();
    this.active = null;
    this.bus.clear();
  }
}
