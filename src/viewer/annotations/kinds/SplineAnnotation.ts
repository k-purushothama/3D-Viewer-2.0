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
const SAMPLES_PER_SEGMENT = 32;

export interface SplineInit extends AnnotationInit {
  points: { position: THREE.Vector3; normal: THREE.Vector3 | null; sceneObjectId: string | null }[];
  closed: boolean;
  resolution: THREE.Vector2;
  disposal: DisposalRegistry;
}

export class SplineAnnotation extends Annotation {
  private cps: ControlPoint[];
  private thickLine: ThickLine;
  private readout: MeasurementLabel;
  private disposal: DisposalRegistry;
  private _closed: boolean;
  private _totalLength: number = 0;

  constructor(init: SplineInit) {
    super({ ...init, kind: 'spline' });
    if (init.points.length < 2) {
      throw new Error('SplineAnnotation requires at least 2 points');
    }
    this.disposal = init.disposal;
    this._closed = init.closed;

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

  get closed(): boolean {
    return this._closed;
  }

  get points(): THREE.Vector3[] {
    return this.cps.map((cp) => cp.position);
  }

  get totalLength(): number {
    return this._totalLength;
  }

  /** Public hook for SplineTool to delete a control point on Alt+Click. */
  removePoint(index: number): boolean {
    if (index < 0 || index >= this.cps.length) return false;
    if (this.cps.length <= 2) return false; // Spline needs at least 2 points.
    const removed = this.cps.splice(index, 1)[0]!;
    this.group.remove(removed);
    // Reindex remaining points so userData is correct.
    for (let i = 0; i < this.cps.length; i++) {
      (this.cps[i] as ControlPoint).userData.pointIndex = i;
    }
    this.refreshGeometry();
    this.emitChange();
    return true;
  }

  refreshGeometry(): void {
    if (this.cps.length < 2) {
      this.thickLine.setPoints([]);
      this._totalLength = 0;
      this.readout.setText('0.0 mm');
      return;
    }
    const positions = this.cps.map((cp) => cp.position);
    const curve = new THREE.CatmullRomCurve3(positions, this._closed, 'centripetal');
    const segCount = this._closed ? this.cps.length : this.cps.length - 1;
    const sampleCount = Math.max(segCount * SAMPLES_PER_SEGMENT, 16);
    const sampled = curve.getPoints(sampleCount);
    this.thickLine.setPoints(sampled);

    // Length.
    let total = 0;
    for (let i = 1; i < sampled.length; i++) {
      total += sampled[i]!.distanceTo(sampled[i - 1]!);
    }
    this._totalLength = total;

    // Label at midpoint of curve.
    const mid = sampled[Math.floor(sampled.length / 2)]!;
    this.readout.object.position.copy(mid);
    this.readout.setText(`${total.toFixed(1)} mm · ${this.cps.length} pts`);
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
      extras: { closed: this._closed },
    };
  }

  override dispose(_registry: DisposalRegistry): void {
    this.readout.dispose();
    this.thickLine.dispose();
    this.group.removeFromParent();
  }
}
