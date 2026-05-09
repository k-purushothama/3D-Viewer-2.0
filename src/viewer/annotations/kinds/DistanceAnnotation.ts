import * as THREE from 'three';
import { Annotation, type AnnotationInit, type SerializedAnnotation } from '../Annotation';
import { ControlPoint } from '../handles/ControlPoint';
import { ThickLine } from '../primitives/makeLine2';
import { makeMeasurementLabel, type MeasurementLabel } from '../primitives/makeLabel';
import type { DisposalRegistry } from '../../core/DisposalRegistry';

const COLOR_DEFAULT = 0xf37021;
const COLOR_SELECTED = 0xffa05c;
const LINEWIDTH_DEFAULT = 2;
const LINEWIDTH_SELECTED = 3;

export interface DistanceInit extends AnnotationInit {
  points: { position: THREE.Vector3; normal: THREE.Vector3 | null; sceneObjectId: string | null }[];
  resolution: THREE.Vector2;
  disposal: DisposalRegistry;
}

export class DistanceAnnotation extends Annotation {
  private cps: ControlPoint[];
  private thickLine: ThickLine;
  private readout: MeasurementLabel;
  private disposal: DisposalRegistry;

  constructor(init: DistanceInit) {
    super({ ...init, kind: 'distance' });
    if (init.points.length !== 2) {
      throw new Error('DistanceAnnotation requires exactly 2 points');
    }
    this.disposal = init.disposal;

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

    this.thickLine = new ThickLine(
      {
        color: COLOR_DEFAULT,
        linewidth: LINEWIDTH_DEFAULT,
        resolution: init.resolution,
        alwaysOnTop: true,
      },
      init.disposal,
    );
    this.thickLine.line.userData.annotationId = this.id;
    this.thickLine.line.userData.toolRaycast = 'select';
    this.group.add(this.thickLine.line);

    this.readout = makeMeasurementLabel('');
    this.readout.object.userData.annotationId = this.id;
    this.group.add(this.readout.object);

    this.refreshGeometry();
  }

  override get controlPoints(): ControlPoint[] {
    return this.cps;
  }

  get distance(): number {
    return this.cps[0]!.position.distanceTo(this.cps[1]!.position);
  }

  refreshGeometry(): void {
    this.thickLine.setPoints([this.cps[0]!.position, this.cps[1]!.position]);
    const mid = new THREE.Vector3()
      .addVectors(this.cps[0]!.position, this.cps[1]!.position)
      .multiplyScalar(0.5);
    this.readout.object.position.copy(mid);
    this.readout.setText(formatMm(this.distance));
  }

  override applySelectionStyle(selected: boolean): void {
    this.thickLine.setColor(selected ? COLOR_SELECTED : COLOR_DEFAULT);
    this.thickLine.setLinewidth(
      selected ? LINEWIDTH_SELECTED : LINEWIDTH_DEFAULT,
    );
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
    this.thickLine.dispose();
    // Geometries / materials live in DisposalRegistry — disposed at registry teardown.
    this.group.removeFromParent();
  }
}

function formatMm(value: number): string {
  return `${value.toFixed(1)} mm`;
}
