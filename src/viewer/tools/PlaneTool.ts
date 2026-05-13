import * as THREE from 'three';
import type { Tool, ToolContext, ToolId } from './Tool';
import { raycastSurface } from './pointerToWorld';
import {
  planeFromThreePoints,
  planeFromTemplate,
} from '../geometry/PlaneFactory';
import type { PlaneTemplate } from '../geometry/Plane';
import type { Plane } from '../geometry/Plane';
import { ThickLine } from '../annotations/primitives/makeLine2';

export type PlaneSubMode = '3-points' | 'template';

export interface PlaneToolEvents {
  subModeChange: { mode: PlaneSubMode };
  draftPoints: { count: number };
}

// Bright accent so the preview line is clearly visible while the user picks
// points. The previous indigo was too dim against typical light/dark scenes.
const PREVIEW_COLOR = 0xff6633;

/**
 * Interactive plane placement.
 *
 * Sub-modes:
 *   - 3-points (default): three surface clicks define a plane
 *   - template: opens an in-viewport popover with axial / coronal / sagittal that
 *     adds a plane fitted to the active stage's bounding box
 *
 * Tool stays active after each placement so the user can chain creations.
 * Esc cancels the current draft.
 */
export class PlaneTool implements Tool {
  readonly id: ToolId = 'plane';

  private ctx!: ToolContext;
  private subMode: PlaneSubMode = '3-points';
  private draft: {
    points: THREE.Vector3[];
    previewLine: ThickLine;
    visualGroup: THREE.Group;
    markers: THREE.Mesh[];
  } | null = null;
  private subModeListeners = new Set<(m: PlaneSubMode) => void>();
  private draftListeners = new Set<(count: number) => void>();

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
    this.startDraft();
  }

  deactivate(): void {
    this.cancelDraft();
  }

  setSubMode(mode: PlaneSubMode): void {
    if (mode === this.subMode) return;
    this.subMode = mode;
    this.cancelDraft();
    if (mode === '3-points') this.startDraft();
    for (const l of this.subModeListeners) l(mode);
  }

  getSubMode(): PlaneSubMode {
    return this.subMode;
  }

  /**
   * Imperative entry point used by the in-viewport "Template" popover. Called
   * by the React layer when the user picks a template in the dropdown.
   */
  applyTemplate(template: PlaneTemplate): void {
    const stage = this.ctx.stages.getActive();
    if (!stage) return;
    const resolution = new THREE.Vector2();
    this.ctx.manager.renderer.getSize(resolution);
    const plane = planeFromTemplate(
      {
        stageId: stage.id,
        stages: this.ctx.stages,
        resolution,
        disposal: this.ctx.manager.registry,
      },
      template,
    );
    this.commit(plane);
  }

  onSubModeChange(fn: (m: PlaneSubMode) => void): () => void {
    this.subModeListeners.add(fn);
    return () => this.subModeListeners.delete(fn);
  }

  onDraftChange(fn: (count: number) => void): () => void {
    this.draftListeners.add(fn);
    return () => this.draftListeners.delete(fn);
  }

  // ---- Tool interface ----
  onPointerMove(_e: PointerEvent): boolean {
    if (!this.draft || this.subMode !== '3-points') return false;
    if (this.draft.points.length === 0) {
      this.draft.previewLine.setPoints([]);
      this.ctx.manager.requestRender();
      return false;
    }
    const cursor = raycastSurface(this.ctx);
    if (!cursor) {
      this.draft.previewLine.setPoints([]);
      this.ctx.manager.requestRender();
      return false;
    }
    const points = [...this.draft.points, cursor.point];
    if (points.length === 3) {
      // Show triangle.
      this.draft.previewLine.setPoints([points[0]!, points[1]!, points[2]!, points[0]!]);
    } else {
      this.draft.previewLine.setPoints(points);
    }
    this.ctx.manager.requestRender();
    return false;
  }

  onClick(e: PointerEvent): boolean {
    if (e.button !== 0) return false;
    if (this.subMode !== '3-points') return false;
    if (!this.draft) this.startDraft();
    const surface = raycastSurface(this.ctx);
    if (!surface) return false;
    this.draft!.points.push(surface.point.clone());
    const marker = this.addPointMarker(surface.point);
    this.draft!.visualGroup.add(marker);
    this.draft!.markers.push(marker);
    this.notifyDraft(this.draft!.points.length);

    if (this.draft!.points.length === 3) {
      this.commitFromPoints(this.draft!.points);
      this.resetPoints();
    }
    this.ctx.manager.requestRender();
    return true;
  }

  onPointerUp(_e: PointerEvent): boolean {
    return false;
  }
  onDoubleClick(_e: PointerEvent): boolean {
    return false;
  }
  onKeyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.draft && this.draft.points.length > 0) {
      this.resetPoints();
      this.ctx.manager.requestRender();
      return true;
    }
    return false;
  }

  // ---- Internal ----
  private notifyDraft(count: number): void {
    for (const l of this.draftListeners) l(count);
  }

  private startDraft(): void {
    if (this.draft) return;
    const visualGroup = new THREE.Group();
    visualGroup.name = 'plane-tool:draft';
    visualGroup.userData.toolRaycast = 'skip';
    const resolution = new THREE.Vector2();
    this.ctx.manager.renderer.getSize(resolution);
    const previewLine = new ThickLine(
      {
        color: PREVIEW_COLOR,
        linewidth: 2.5,
        dashed: true,
        dashSize: 5,
        gapSize: 3,
        resolution,
        alwaysOnTop: true,
        transparent: true,
        opacity: 1,
      },
      this.ctx.manager.registry,
    );
    visualGroup.add(previewLine.line);
    const activeId = this.ctx.stages.getActiveId();
    if (activeId) {
      this.ctx.manager.planeLayer.getLayer(activeId).add(visualGroup);
    }
    this.draft = { points: [], previewLine, visualGroup, markers: [] };
  }

  /** Visible click marker: a small accent-colored sphere placed at a picked
   * point so the user can see exactly where each click landed. */
  private addPointMarker(at: THREE.Vector3): THREE.Mesh {
    const geom = new THREE.SphereGeometry(1.4, 16, 12);
    const mat = new THREE.MeshBasicMaterial({
      color: PREVIEW_COLOR,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(at);
    mesh.renderOrder = 999;
    mesh.userData.toolRaycast = 'skip';
    this.ctx.manager.registry.track(geom);
    this.ctx.manager.registry.track(mat);
    return mesh;
  }

  private resetPoints(): void {
    if (!this.draft) return;
    this.draft.points = [];
    this.draft.previewLine.setPoints([]);
    for (const m of this.draft.markers) m.removeFromParent();
    this.draft.markers = [];
    this.notifyDraft(0);
  }

  private cancelDraft(): void {
    if (!this.draft) return;
    this.draft.previewLine.dispose();
    this.draft.visualGroup.removeFromParent();
    this.draft = null;
    this.notifyDraft(0);
    this.ctx.manager.requestRender();
  }

  private commitFromPoints(points: THREE.Vector3[]): void {
    const stage = this.ctx.stages.getActive();
    if (!stage) return;
    const resolution = new THREE.Vector2();
    this.ctx.manager.renderer.getSize(resolution);
    const plane = planeFromThreePoints(
      {
        stageId: stage.id,
        stages: this.ctx.stages,
        resolution,
        disposal: this.ctx.manager.registry,
      },
      points[0]!,
      points[1]!,
      points[2]!,
    );
    if (!plane) return;
    this.commit(plane);
  }

  private commit(plane: Plane): void {
    // Plane creation is intentionally non-undoable in v1: redoing requires
    // rebuilding the disposed visuals from the origin descriptor with the
    // SAME id, which is its own follow-up. Users can delete planes manually
    // via the sidebar trash.
    this.ctx.planes.add(plane);
    this.ctx.planes.select(plane.id);
  }
}
