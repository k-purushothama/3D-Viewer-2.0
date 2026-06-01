import * as THREE from 'three';
import { PlaneVisual } from './PlaneVisual';
import {
  centroid,
  normalFromThreePoints,
} from './planeMath';
import type { DisposalRegistry } from '../core/DisposalRegistry';

/**
 * Anatomical-plane presets. The internal IDs map to the standard medical
 * planes the user sees in the UI:
 *   axial    → world XY plane, normal along Z (separates superior / inferior)
 *   coronal  → world XZ plane, normal along Y (separates anterior / posterior)
 *   sagittal → world YZ plane, normal along X (separates left / right)
 */
export type PlaneTemplate = 'axial' | 'coronal' | 'sagittal';

export type PlaneOrigin =
  | { kind: 'three-points'; p1: THREE.Vector3; p2: THREE.Vector3; p3: THREE.Vector3 }
  | {
      kind: 'two-points-normal';
      p1: THREE.Vector3;
      p2: THREE.Vector3;
      normal: THREE.Vector3;
    }
  | { kind: 'template'; template: PlaneTemplate; point: THREE.Vector3; normal: THREE.Vector3 };

export interface SerializedPlane {
  id: string;
  stageId: string;
  label: string;
  point: [number, number, number];
  normal: [number, number, number];
  /** Plane extents (mm). Independent width/height since v2. */
  width: number;
  height: number;
  /**
   * Largest extent (mm). Retained for backward-compatibility with plan files
   * written before width/height were split; readers prefer width/height when
   * present and fall back to `size`.
   */
  size: number;
  visible: boolean;
}

export interface PlaneInit {
  id: string;
  stageId: string;
  label?: string;
  origin: PlaneOrigin;
  /** Plane extents (mm). Pass equal values for a square plane. */
  width: number;
  height: number;
  resolution: THREE.Vector2;
  disposal: DisposalRegistry;
}

/**
 * One reference plane. Owns its visual + math representation. Mutations
 * (recompute, flipNormal, setSize) emit via the registry's onChange callback.
 */
export class Plane {
  readonly id: string;
  readonly stageId: string;
  readonly visual: PlaneVisual;
  readonly mathPlane: THREE.Plane;

  private _label: string;
  private _origin: PlaneOrigin;
  private _point: THREE.Vector3;
  private _normal: THREE.Vector3;
  private _width: number;
  private _height: number;
  private _visible = true;
  private _selected = false;
  private _onChange: ((id: string) => void) | null = null;

  constructor(init: PlaneInit) {
    this.id = init.id;
    this.stageId = init.stageId;
    this._label = init.label ?? 'Plane';
    this._origin = init.origin;
    this._width = Math.max(init.width, 1);
    this._height = Math.max(init.height, 1);
    this._point = new THREE.Vector3();
    this._normal = new THREE.Vector3(0, 0, 1);
    this.mathPlane = new THREE.Plane();
    this.visual = new PlaneVisual(init.disposal, init.resolution);
    this.recompute();
  }

  attachChangeHandler(handler: (id: string) => void): void {
    this._onChange = handler;
  }

  protected emitChange(): void {
    this._onChange?.(this.id);
  }

  get label(): string {
    return this._label;
  }
  setLabel(value: string): void {
    const trimmed = value.trim();
    if (!trimmed || trimmed === this._label) return;
    this._label = trimmed;
    this.visual.update(this._point, this._normal, this._width, this._height, this._label);
    this.emitChange();
  }

  get origin(): PlaneOrigin {
    return this._origin;
  }

  get point(): THREE.Vector3 {
    return this._point;
  }
  get normal(): THREE.Vector3 {
    return this._normal;
  }
  get width(): number {
    return this._width;
  }
  get height(): number {
    return this._height;
  }
  /** Largest extent — convenience for fit-to-view / helper-point math that
   *  only needs an overall scale, not the individual dimensions. */
  get size(): number {
    return Math.max(this._width, this._height);
  }

  get visible(): boolean {
    return this._visible;
  }
  setVisible(v: boolean): void {
    if (v === this._visible) return;
    this._visible = v;
    this.visual.setVisible(v);
    this.emitChange();
  }

  get selected(): boolean {
    return this._selected;
  }
  setSelected(v: boolean): void {
    if (v === this._selected) return;
    this._selected = v;
    this.visual.setSelected(v);
    this.emitChange();
  }

  /**
   * Recompute point + normal + math plane + visual from the current origin
   * descriptor. Call this after mutating origin (e.g. dragging a 3-point
   * handle).
   */
  recompute(): void {
    const o = this._origin;
    if (o.kind === 'three-points') {
      const n = normalFromThreePoints(o.p1, o.p2, o.p3);
      if (!n) {
        // Degenerate — keep last good values.
        return;
      }
      this._normal.copy(n);
      this._point.copy(centroid([o.p1, o.p2, o.p3]));
    } else if (o.kind === 'two-points-normal') {
      this._normal.copy(o.normal).normalize();
      this._point.copy(centroid([o.p1, o.p2]));
    } else {
      this._normal.copy(o.normal).normalize();
      this._point.copy(o.point);
    }
    this.mathPlane.setFromNormalAndCoplanarPoint(this._normal, this._point);
    this.visual.update(this._point, this._normal, this._width, this._height, this._label);
  }

  /** Translate the plane along its normal by `delta` (mm). */
  translateAlongNormal(delta: number): void {
    const offset = this._normal.clone().multiplyScalar(delta);
    this._point.add(offset);
    // Update origin so future recomputes preserve the translation.
    if (this._origin.kind === 'template') {
      this._origin.point.copy(this._point);
    } else if (this._origin.kind === 'three-points') {
      this._origin.p1.add(offset);
      this._origin.p2.add(offset);
      this._origin.p3.add(offset);
    } else {
      this._origin.p1.add(offset);
      this._origin.p2.add(offset);
    }
    this.mathPlane.setFromNormalAndCoplanarPoint(this._normal, this._point);
    this.visual.update(this._point, this._normal, this._width, this._height, this._label);
    this.emitChange();
  }

  flipNormal(): void {
    this._normal.negate();
    if (this._origin.kind === 'two-points-normal' || this._origin.kind === 'template') {
      this._origin.normal.negate();
    }
    this.mathPlane.setFromNormalAndCoplanarPoint(this._normal, this._point);
    this.visual.update(this._point, this._normal, this._width, this._height, this._label);
    this.emitChange();
  }

  setWidth(value: number): void {
    const next = Math.max(value, 1);
    if (next === this._width) return;
    this._width = next;
    this.visual.update(this._point, this._normal, this._width, this._height, this._label);
    this.emitChange();
  }

  setHeight(value: number): void {
    const next = Math.max(value, 1);
    if (next === this._height) return;
    this._height = next;
    this.visual.update(this._point, this._normal, this._width, this._height, this._label);
    this.emitChange();
  }

  /** Set both extents at once. Pass equal values for a square plane. */
  setSize(width: number, height: number = width): void {
    const w = Math.max(width, 1);
    const h = Math.max(height, 1);
    if (w === this._width && h === this._height) return;
    this._width = w;
    this._height = h;
    this.visual.update(this._point, this._normal, this._width, this._height, this._label);
    this.emitChange();
  }

  serialize(): SerializedPlane {
    return {
      id: this.id,
      stageId: this.stageId,
      label: this._label,
      point: [this._point.x, this._point.y, this._point.z],
      normal: [this._normal.x, this._normal.y, this._normal.z],
      width: this._width,
      height: this._height,
      size: Math.max(this._width, this._height),
      visible: this._visible,
    };
  }

  dispose(_registry: DisposalRegistry): void {
    this.visual.dispose();
  }
}
