import { nanoid } from 'nanoid';
import { MeasurementTool, type DraftPoint } from './MeasurementTool';
import type { ToolId } from './Tool';
import { SplineAnnotation } from '../annotations/kinds/SplineAnnotation';
import type { Annotation } from '../annotations/Annotation';
import type { Command } from '../history/UndoStack';

export class SplineTool extends MeasurementTool {
  readonly id: ToolId = 'spline';

  private closeOnFinalize = false;

  protected get requiredPoints(): number | 'unbounded' {
    return 'unbounded';
  }

  protected override onBeforeFinalize(e?: PointerEvent): void {
    // Shift on the finalize click closes the spline.
    this.closeOnFinalize = !!e?.shiftKey;
  }

  protected finalize(points: DraftPoint[]): Annotation | null {
    if (points.length < 2) {
      this.closeOnFinalize = false;
      return null;
    }
    const stage = this.ctx.stages.getActive();
    if (!stage) {
      this.closeOnFinalize = false;
      return null;
    }

    const id = nanoid(10);
    const closed = this.closeOnFinalize;
    this.closeOnFinalize = false;
    const stageId = stage.id;
    const annotations = this.ctx.annotations;
    const ctx = this.ctx;

    const build = (): SplineAnnotation => {
      const annotation = new SplineAnnotation({
        id,
        kind: 'spline',
        stageId,
        createdAt: Date.now(),
        points,
        closed,
        resolution: this.getResolution(),
        disposal: ctx.manager.registry,
      });
      // Wire Alt+click handler — drag controller looks up this hook on the group.
      annotation.group.userData.onAltClickHandle = (pointIndex: number) =>
        annotation.removePoint(pointIndex);
      return annotation;
    };

    let instance: SplineAnnotation | null = build();
    annotations.add(instance);

    const cmd: Command = {
      label: 'Add spline',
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
    const positions = points.map((p) => p.position.clone());
    if (preview) positions.push(preview.position.clone());
    previewLine.setPoints(positions);

    if (positions.length >= 2) {
      let total = 0;
      for (let i = 1; i < positions.length; i++) {
        total += positions[i]!.distanceTo(positions[i - 1]!);
      }
      const mid = positions[Math.floor(positions.length / 2)]!;
      liveLabel.object.position.copy(mid);
      liveLabel.setText(`${total.toFixed(1)} mm · ${points.length} pts`);
      liveLabel.object.visible = true;
    } else {
      liveLabel.object.visible = false;
    }
  }
}
