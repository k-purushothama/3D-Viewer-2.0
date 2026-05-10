import * as THREE from 'three';
import type { Tool, ToolContext, ToolId } from './Tool';
import { raycastSurface, projectOnViewPlane } from './pointerToWorld';
import type { Annotation } from '../annotations/Annotation';
import { ThickLine } from '../annotations/primitives/makeLine2';
import { screenConstantScale } from '../annotations/handles/scaleForCamera';
import {
  makeMeasurementLabel,
  type MeasurementLabel,
} from '../annotations/primitives/makeLabel';

export interface DraftPoint {
  position: THREE.Vector3;
  normal: THREE.Vector3 | null;
  sceneObjectId: string | null;
}

interface DraftState {
  points: DraftPoint[];
  preview: DraftPoint | null;
  visualGroup: THREE.Group;
  previewLine: ThickLine;
  ghostHandle: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  liveLabel: MeasurementLabel;
}

const PREVIEW_COLOR = 0x9aa3b2;
const GHOST_COLOR = 0xf37021;

/**
 * Abstract base for tools that build an annotation from a sequence of clicks.
 * Subclasses implement `requiredPoints` (or 'unbounded'), `finalize`, and
 * `renderPreview`. The base provides:
 *   - draft state lifecycle
 *   - dashed preview line + ghost handle visualisation
 *   - live label updates
 *   - escape-to-cancel
 *   - auto-finalize when requiredPoints is reached
 */
export abstract class MeasurementTool implements Tool {
  abstract readonly id: ToolId;
  protected ctx!: ToolContext;
  protected draft: DraftState | null = null;

  protected abstract get requiredPoints(): number | 'unbounded';
  /** Build and return a persistent annotation from the placed points. */
  protected abstract finalize(points: DraftPoint[]): Annotation | null;
  /** Update preview line / label content based on current draft state. */
  protected abstract renderPreview(): void;

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
    this.beginDraft();
  }

  deactivate(): void {
    this.cancelDraft();
  }

  protected beginDraft(): void {
    if (this.draft) return;
    const visualGroup = new THREE.Group();
    visualGroup.name = `${this.id}:draft`;
    visualGroup.userData.toolRaycast = 'skip';
    visualGroup.renderOrder = 998;

    const previewLine = new ThickLine(
      {
        color: PREVIEW_COLOR,
        linewidth: 1.5,
        dashed: true,
        dashSize: 4,
        gapSize: 4,
        resolution: this.getResolution(),
        alwaysOnTop: true,
        transparent: true,
        opacity: 0.85,
      },
      this.ctx.manager.registry,
    );
    visualGroup.add(previewLine.line);

    const ghostGeom = this.ctx.manager.registry.track(
      new THREE.SphereGeometry(1, 16, 12),
    );
    const ghostMat = this.ctx.manager.registry.track(
      new THREE.MeshBasicMaterial({
        color: GHOST_COLOR,
        transparent: true,
        opacity: 0.5,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const ghostHandle = new THREE.Mesh(ghostGeom, ghostMat);
    ghostHandle.userData.toolRaycast = 'skip';
    ghostHandle.renderOrder = 999;
    ghostHandle.visible = false;
    visualGroup.add(ghostHandle);

    const liveLabel = makeMeasurementLabel('');
    liveLabel.object.visible = false;
    visualGroup.add(liveLabel.object);

    const activeId = this.ctx.stages.getActiveId();
    if (activeId) {
      this.ctx.manager.annotationLayer.getLayer(activeId).add(visualGroup);
    }

    this.draft = {
      points: [],
      preview: null,
      visualGroup,
      previewLine,
      ghostHandle,
      liveLabel,
    };

    this.ctx.bus.emit('draftStart', { id: this.id });
  }

  protected cancelDraft(): void {
    if (!this.draft) return;
    this.draft.previewLine.dispose();
    this.draft.liveLabel.dispose();
    this.draft.visualGroup.removeFromParent();
    // Geometries / materials freed at registry teardown — noop here.
    this.ctx.bus.emit('draftCancel', { id: this.id });
    this.draft = null;
    this.ctx.manager.requestRender();
  }

  protected resetDraft(): void {
    if (!this.draft) return;
    this.draft.points = [];
    this.draft.preview = null;
    this.draft.previewLine.setPoints([]); // hides the line; setPoints handles <2 case
    this.draft.ghostHandle.visible = false;
    this.draft.liveLabel.setText('');
    this.draft.liveLabel.object.visible = false;
  }

  /** Resize the ghost handle to match the current camera so it's screen-constant. */
  protected updateGhostScale(): void {
    if (!this.draft) return;
    const m = this.ctx.manager;
    const camera = m.camera.activeCamera;
    const fallback =
      Math.abs(m.camera.orthographic.top - m.camera.orthographic.bottom) / 2;
    const renderer = m.renderer;
    const size = new THREE.Vector2();
    renderer.getSize(size);
    const scale = screenConstantScale(
      camera,
      this.draft.ghostHandle.position,
      size.y,
      fallback,
      2.5,
    );
    this.draft.ghostHandle.scale.setScalar(scale);
  }

  /**
   * Resolve the cursor to a 3D point. Returns null when the cursor isn't
   * over a mesh — measurement tools require surface hits, so callers should
   * skip placement when this is null.
   */
  protected resolveCursor(): DraftPoint | null {
    // Distance / Angle / Spline are happy to land on planes too — clinically
    // a reference plane is a valid measurement target.
    const surface = raycastSurface(this.ctx, { includePlanes: true });
    if (!surface) return null;
    return {
      position: surface.point,
      normal: surface.normal,
      sceneObjectId: surface.sceneObjectId,
    };
  }

  protected getResolution(): THREE.Vector2 {
    const size = new THREE.Vector2();
    this.ctx.manager.renderer.getSize(size);
    return size;
  }

  protected cameraForward(): THREE.Vector3 {
    const out = new THREE.Vector3();
    this.ctx.manager.camera.activeCamera.getWorldDirection(out);
    return out;
  }

  // ---------- Tool interface ----------

  onPointerMove(_e: PointerEvent): boolean {
    if (!this.draft) return false;
    const cursor = this.resolveCursor();
    if (!cursor) {
      // Off-surface — hide preview so the user knows placement isn't possible.
      this.draft.preview = null;
      this.draft.ghostHandle.visible = false;
      this.draft.liveLabel.object.visible = false;
      this.draft.previewLine.setPoints([]); // hides
      this.ctx.manager.requestRender();
      return false;
    }
    this.draft.preview = cursor;
    this.draft.ghostHandle.position.copy(cursor.position);
    this.draft.ghostHandle.visible = true;
    this.updateGhostScale();
    this.renderPreview();
    this.ctx.manager.requestRender();
    return false; // pointer moves never block; navigation should still work.
  }

  onClick(e: PointerEvent): boolean {
    if (e.button !== 0) return false;
    if (!this.draft) this.beginDraft();

    // The browser fires two click events for a double-click. For unbounded
    // tools, the second click would otherwise add a duplicate point. Skip
    // it; the dblclick handler finalizes with the points already placed.
    if (e.detail >= 2 && this.requiredPoints === 'unbounded') {
      return true;
    }

    const cursor = this.resolveCursor();
    if (!cursor) {
      // Click missed the model — don't place a point. Refuses placement on
      // the empty viewport and on annotation visuals.
      return false;
    }

    this.draft!.points.push(cursor);
    this.draft!.preview = null;

    const required = this.requiredPoints;
    if (required !== 'unbounded' && this.draft!.points.length >= required) {
      this.commitFinalize();
    } else {
      this.renderPreview();
      this.ctx.manager.requestRender();
    }
    return true;
  }

  onPointerUp(_e: PointerEvent): boolean {
    return false;
  }

  onDoubleClick(e: PointerEvent): boolean {
    if (e.button !== 0) return false;
    if (!this.draft) return false;
    if (this.requiredPoints === 'unbounded') {
      // Finalize the unbounded draft if eligible (≥ 2 points).
      // The point committed by the first click of the dblclick is already in
      // points[]; just finalize.
      if (this.draft.points.length >= 2) {
        this.commitFinalize(e);
        return true;
      }
    }
    return false;
  }

  onKeyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') {
      if (this.draft && this.draft.points.length > 0) {
        this.resetDraft();
        this.ctx.manager.requestRender();
        return true;
      }
      return false;
    }
    if (e.key === 'Enter') {
      if (
        this.requiredPoints === 'unbounded' &&
        this.draft &&
        this.draft.points.length >= 2
      ) {
        this.commitFinalize();
        return true;
      }
    }
    return false;
  }

  protected commitFinalize(e?: PointerEvent): void {
    if (!this.draft) return;
    const points = this.draft.points.slice();
    // Hand off to subclass.
    this.onBeforeFinalize?.(e);
    const annotation = this.finalize(points);
    this.resetDraft();
    if (annotation) {
      // Auto-select so handles appear immediately.
      this.ctx.annotations.select(annotation.id);
      this.ctx.bus.emit('draftFinalize', {
        id: this.id,
        annotationId: annotation.id,
      });
    }
    this.ctx.manager.requestRender();
  }

  /** Override to read modifier keys at finalize time (e.g. SplineTool's Shift-close). */
  protected onBeforeFinalize?(e?: PointerEvent): void;
}
