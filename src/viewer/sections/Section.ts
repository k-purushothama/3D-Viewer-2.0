import * as THREE from 'three';
import type { Plane } from '../geometry/Plane';

export type SectionSide = 'positive' | 'negative';
export type SectionScope = 'stage' | { objectIds: string[] };

export interface SectionInit {
  id: string;
  stageId: string;
  planeId: string;
  side: SectionSide;
  scope: SectionScope;
  enabled: boolean;
  /** Translation along the plane normal, applied on top of the Plane's own point. */
  offset: number;
}

/**
 * One active clipping plane bound to a Plane. Owns a single THREE.Plane
 * instance that gets installed into the affected materials' clippingPlanes
 * array via the SectionRegistry.
 *
 * Cap rendering (stencil-based fill of cross-sections) is intentionally out
 * of scope for this version — clipping alone is fully functional.
 */
export class Section {
  readonly id: string;
  readonly stageId: string;
  readonly planeId: string;
  readonly threePlane: THREE.Plane;

  private _side: SectionSide;
  private _scope: SectionScope;
  private _enabled: boolean;
  private _offset: number;
  private _onChange: ((id: string) => void) | null = null;

  constructor(init: SectionInit) {
    this.id = init.id;
    this.stageId = init.stageId;
    this.planeId = init.planeId;
    this._side = init.side;
    this._scope = init.scope;
    this._enabled = init.enabled;
    this._offset = init.offset;
    this.threePlane = new THREE.Plane();
  }

  attachChangeHandler(handler: (id: string) => void): void {
    this._onChange = handler;
  }

  get side(): SectionSide {
    return this._side;
  }
  setSide(side: SectionSide): void {
    if (side === this._side) return;
    this._side = side;
    this._onChange?.(this.id);
  }

  get scope(): SectionScope {
    return this._scope;
  }
  setScope(scope: SectionScope): void {
    this._scope = scope;
    this._onChange?.(this.id);
  }

  get enabled(): boolean {
    return this._enabled;
  }
  setEnabled(v: boolean): void {
    if (v === this._enabled) return;
    this._enabled = v;
    this._onChange?.(this.id);
  }

  get offset(): number {
    return this._offset;
  }
  setOffset(v: number): void {
    if (v === this._offset) return;
    this._offset = v;
    this._onChange?.(this.id);
  }

  /**
   * Recompute the THREE.Plane from the bound Plane + offset + side.
   *
   * THREE.Plane equation is `n·x + constant = 0`. Material clipping discards
   * fragments where this evaluates to NEGATIVE. So:
   *   - 'positive' (keep the +n side): plane normal points along +n.
   *   - 'negative' (keep the -n side): plane normal flipped.
   */
  recompute(plane: Plane): void {
    const normal = plane.normal.clone();
    const point = plane.point.clone().addScaledVector(normal, this._offset);
    if (this._side === 'negative') normal.negate();
    this.threePlane.setFromNormalAndCoplanarPoint(normal, point);
  }
}
