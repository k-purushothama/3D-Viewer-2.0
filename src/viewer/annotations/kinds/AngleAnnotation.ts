import * as THREE from 'three';
import { Annotation, type AnnotationInit, type SerializedAnnotation } from '../Annotation';
import { ControlPoint } from '../handles/ControlPoint';
import { ThickLine } from '../primitives/makeLine2';
import { makeMeasurementLabel, type MeasurementLabel } from '../primitives/makeLabel';
import {
  angleDegrees,
  defaultArcRadius,
  sampleAngleArc,
} from '../primitives/makeArc';
import type { DisposalRegistry } from '../../core/DisposalRegistry';
import type { CameraController } from '../../core/CameraController';

const COLOR_DEFAULT = 0xf37021;
const COLOR_SELECTED = 0xffa05c;
const LINEWIDTH_DEFAULT = 2;
const LINEWIDTH_SELECTED = 3;
const COLOR_ARC = 0xf37021;
const LINEWIDTH_ARC = 1.5;

export interface AngleInit extends AnnotationInit {
  points: { position: THREE.Vector3; normal: THREE.Vector3 | null; sceneObjectId: string | null }[];
  resolution: THREE.Vector2;
  disposal: DisposalRegistry;
  /** Used as a fallback for arc plane on degenerate near-180° angles. */
  cameraController: CameraController;
}

export class AngleAnnotation extends Annotation {
  private cps: ControlPoint[];
  private legA: ThickLine;
  private legB: ThickLine;
  private arcLine: ThickLine;
  private readout: MeasurementLabel;
  private disposal: DisposalRegistry;
  private cameraController: CameraController;

  constructor(init: AngleInit) {
    super({ ...init, kind: 'angle' });
    if (init.points.length !== 3) {
      throw new Error('AngleAnnotation requires exactly 3 points (P1, vertex, P2)');
    }
    this.disposal = init.disposal;
    this.cameraController = init.cameraController;

    this.cps = init.points.map(
      (p, i) =>
        new ControlPoint(
          {
            annotationId: this.id,
            pointIndex: i,
            position: p.position,
            normal: p.normal,
            sceneObjectId: p.sceneObjectId,
          },
          init.disposal,
        ),
    );
    for (const cp of this.cps) this.group.add(cp);

    this.legA = new ThickLine(
      {
        color: COLOR_DEFAULT,
        linewidth: LINEWIDTH_DEFAULT,
        resolution: init.resolution,
        alwaysOnTop: true,
      },
      init.disposal,
    );
    this.legB = new ThickLine(
      {
        color: COLOR_DEFAULT,
        linewidth: LINEWIDTH_DEFAULT,
        resolution: init.resolution,
        alwaysOnTop: true,
      },
      init.disposal,
    );
    this.arcLine = new ThickLine(
      {
        color: COLOR_ARC,
        linewidth: LINEWIDTH_ARC,
        resolution: init.resolution,
        alwaysOnTop: true,
      },
      init.disposal,
    );
    this.legA.line.userData.annotationId = this.id;
    this.legB.line.userData.annotationId = this.id;
    this.arcLine.line.userData.annotationId = this.id;
    this.legA.line.userData.toolRaycast = 'select';
    this.legB.line.userData.toolRaycast = 'select';
    this.arcLine.line.userData.toolRaycast = 'select';

    this.group.add(this.legA.line, this.legB.line, this.arcLine.line);

    this.readout = makeMeasurementLabel('');
    this.readout.object.userData.annotationId = this.id;
    this.group.add(this.readout.object);

    this.refreshGeometry();
  }

  override get controlPoints(): ControlPoint[] {
    return this.cps;
  }

  get degrees(): number {
    const v = this.cps[1]!.position;
    return angleDegrees(v, this.cps[0]!.position, this.cps[2]!.position);
  }

  refreshGeometry(): void {
    const p1 = this.cps[0]!.position;
    const v = this.cps[1]!.position;
    const p2 = this.cps[2]!.position;

    this.legA.setPoints([p1, v]);
    this.legB.setPoints([v, p2]);

    // Fallback arc-plane normal for the rare degenerate case where p1, v, p2
    // are collinear or nearly 180° apart. Use camera up so the arc faces the
    // user when nothing else can be inferred.
    const cameraUp = this.cameraController.activeCamera.up.clone();

    const radius = defaultArcRadius(v, p1, p2);
    const arcPoints = sampleAngleArc(v, p1, p2, radius, 32, cameraUp);
    this.arcLine.setPoints(arcPoints);

    if (arcPoints.length > 0) {
      const mid = arcPoints[Math.floor(arcPoints.length / 2)]!;
      this.readout.object.position.copy(mid);
    } else {
      this.readout.object.position.copy(v);
    }
    this.readout.setText(formatDegrees(this.degrees));
  }

  override applySelectionStyle(selected: boolean): void {
    const color = selected ? COLOR_SELECTED : COLOR_DEFAULT;
    const w = selected ? LINEWIDTH_SELECTED : LINEWIDTH_DEFAULT;
    this.legA.setColor(color);
    this.legA.setLinewidth(w);
    this.legB.setColor(color);
    this.legB.setLinewidth(w);
    this.arcLine.setColor(color);
    this.readout.setSelected(selected);
    for (const cp of this.cps) cp.setSelected(selected);
  }

  override serialize(): SerializedAnnotation {
    return {
      id: this.id,
      kind: this.kind,
      stageId: this.stageId,
      label: this._label,
      createdAt: this.createdAt,
      points: this.cps.map((cp) => ({
        position: [cp.position.x, cp.position.y, cp.position.z],
        normal: cp.surfaceNormal
          ? [cp.surfaceNormal.x, cp.surfaceNormal.y, cp.surfaceNormal.z]
          : null,
        sceneObjectId: cp.sceneObjectId,
      })),
      extras: {},
    };
  }

  override dispose(_registry: DisposalRegistry): void {
    this.readout.dispose();
    this.legA.dispose();
    this.legB.dispose();
    this.arcLine.dispose();
    this.group.removeFromParent();
  }
}

function formatDegrees(value: number): string {
  return `${value.toFixed(1)}°`;
}
