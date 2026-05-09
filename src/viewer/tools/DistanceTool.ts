import * as THREE from 'three';
import { nanoid } from 'nanoid';
import { MeasurementTool, type DraftPoint } from './MeasurementTool';
import type { ToolId } from './Tool';
import { DistanceAnnotation } from '../annotations/kinds/DistanceAnnotation';
import type { Annotation } from '../annotations/Annotation';
import type { Command } from '../history/UndoStack';

export class DistanceTool extends MeasurementTool {
  readonly id: ToolId = 'distance';

  protected get requiredPoints(): number {
    return 2;
  }

  protected finalize(points: DraftPoint[]): Annotation | null {
    if (points.length !== 2) return null;
    const stage = this.ctx.stages.getActive();
    if (!stage) return null;

    const id = nanoid(10);
    const stageId = stage.id;
    const annotations = this.ctx.annotations;
    const ctx = this.ctx;

    const buildAnnotation = (): DistanceAnnotation =>
      new DistanceAnnotation({
        id,
        kind: 'distance',
        stageId,
        createdAt: Date.now(),
        points,
        resolution: this.getResolution(),
        disposal: ctx.manager.registry,
      });

    let instance: DistanceAnnotation | null = buildAnnotation();
    annotations.add(instance);

    const cmd: Command = {
      label: 'Add distance',
      do: () => {
        if (!instance) instance = buildAnnotation();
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
    if (points.length === 1 && preview) {
      const p1 = points[0]!.position;
      const p2 = preview.position;
      previewLine.setPoints([p1, p2]);
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      liveLabel.object.position.copy(mid);
      liveLabel.setText(`${p1.distanceTo(p2).toFixed(1)} mm`);
      liveLabel.object.visible = true;
      return;
    }
    previewLine.setPoints(points.map((p) => p.position));
  }
}
