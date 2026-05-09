import * as THREE from 'three';
import { nanoid } from 'nanoid';
import { MeasurementTool, type DraftPoint } from './MeasurementTool';
import type { ToolId } from './Tool';
import { AngleAnnotation } from '../annotations/kinds/AngleAnnotation';
import { angleDegrees, defaultArcRadius, sampleAngleArc } from '../annotations/primitives/makeArc';
import type { Annotation } from '../annotations/Annotation';
import type { Command } from '../history/UndoStack';

export class AngleTool extends MeasurementTool {
  readonly id: ToolId = 'angle';

  protected get requiredPoints(): number {
    return 3;
  }

  protected finalize(points: DraftPoint[]): Annotation | null {
    if (points.length !== 3) return null;
    const stage = this.ctx.stages.getActive();
    if (!stage) return null;

    const id = nanoid(10);
    const stageId = stage.id;
    const annotations = this.ctx.annotations;
    const ctx = this.ctx;

    const build = (): AngleAnnotation =>
      new AngleAnnotation({
        id,
        kind: 'angle',
        stageId,
        createdAt: Date.now(),
        points,
        resolution: this.getResolution(),
        disposal: ctx.manager.registry,
        cameraController: ctx.manager.camera,
      });

    let instance: AngleAnnotation | null = build();
    annotations.add(instance);

    const cmd: Command = {
      label: 'Add angle',
      do: () => {
        if (!instance) instance = build();
        annotations.add(instance);
        ctx.manager.requestRender();
      },
      undo: () => {
        annotations.remove(id);
        instance = null;
        ctx.manager.requestRender();
      },
    };
    ctx.history.recordApplied(cmd);
    return instance;
  }

  protected renderPreview(): void {
    if (!this.draft) return;
    const { points, preview, previewLine, liveLabel } = this.draft;
    if (points.length === 0) {
      previewLine.setPoints([]);
      liveLabel.object.visible = false;
      return;
    }
    if (points.length === 1) {
      // P1 placed; preview goes P1→cursor.
      const p1 = points[0]!.position;
      const target = preview?.position ?? p1;
      previewLine.setPoints([p1, target]);
      liveLabel.object.visible = false;
      return;
    }
    if (points.length === 2) {
      // P1, V placed; preview goes P1→V (committed) and V→cursor (dashed).
      // Approach: use previewLine for V→cursor only, since the committed P1→V
      // segment will be recreated in the final annotation. To show both, use
      // a single polyline P1, V, cursor.
      const p1 = points[0]!.position;
      const v = points[1]!.position;
      const cursor = preview?.position ?? v;
      previewLine.setPoints([p1, v, cursor]);

      // Live arc + degree readout near vertex.
      const cameraUp = this.ctx.manager.camera.activeCamera.up.clone();
      const r = defaultArcRadius(v, p1, cursor);
      const arcPts = sampleAngleArc(v, p1, cursor, r, 24, cameraUp);
      if (arcPts.length > 0) {
        const mid = arcPts[Math.floor(arcPts.length / 2)]!;
        liveLabel.object.position.copy(mid);
      } else {
        liveLabel.object.position.copy(v);
      }
      liveLabel.setText(`${angleDegrees(v, p1, cursor).toFixed(1)}°`);
      liveLabel.object.visible = true;
      return;
    }
  }
}
