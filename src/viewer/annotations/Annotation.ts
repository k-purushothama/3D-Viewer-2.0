import * as THREE from 'three';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import type { ControlPoint } from './handles/ControlPoint';

interface CSS2DLike {
  isCSS2DObject?: boolean;
  element?: HTMLElement;
}

export type AnnotationKind = 'distance' | 'angle' | 'spline' | 'note3d';

export interface AnnotationInit {
  id: string;
  kind: AnnotationKind;
  stageId: string;
  label?: string;
  createdAt: number;
}

export interface SerializedControlPoint {
  position: [number, number, number];
  /** Surface normal at the snapped point, if it was snapped to a mesh. */
  normal: [number, number, number] | null;
  /** Backref to the SceneObject the point was snapped to, if any. */
  sceneObjectId: string | null;
}

export interface SerializedAnnotation {
  id: string;
  kind: AnnotationKind;
  stageId: string;
  label: string;
  createdAt: number;
  points: SerializedControlPoint[];
  /** Subclass-specific extras (e.g. closed for spline, text for note). */
  extras: Record<string, unknown>;
}

/**
 * Base class for all annotations. Concrete subclasses live in
 * src/viewer/annotations/kinds/. Each owns its visuals as children of `group`,
 * which is added to the per-stage AnnotationLayer.
 */
export abstract class Annotation {
  readonly id: string;
  readonly kind: AnnotationKind;
  readonly stageId: string;
  readonly group: THREE.Group;
  readonly createdAt: number;

  protected _label: string;
  protected _visible: boolean = true;
  protected _selected: boolean = false;

  /** Notification hook set by the registry — call after any mutation. */
  protected _onChange: ((id: string) => void) | null = null;

  constructor(init: AnnotationInit) {
    this.id = init.id;
    this.kind = init.kind;
    this.stageId = init.stageId;
    this.createdAt = init.createdAt;
    this._label = init.label ?? defaultLabelFor(init.kind);
    this.group = new THREE.Group();
    this.group.name = `Annotation:${init.kind}:${init.id}`;
    this.group.userData.annotationId = init.id;
    this.group.userData.annotationKind = init.kind;
  }

  /** Hook called by AnnotationRegistry on add. */
  attachChangeHandler(handler: (id: string) => void): void {
    this._onChange = handler;
  }

  protected emitChange(): void {
    this._onChange?.(this.id);
  }

  abstract get controlPoints(): ControlPoint[];
  abstract refreshGeometry(): void;
  abstract serialize(): SerializedAnnotation;
  abstract dispose(registry: DisposalRegistry): void;

  /**
   * World-space bounding box, computed from control point positions plus any
   * extra visuals. Used by the sidebar's "fly to" action.
   */
  getBoundingBox(target = new THREE.Box3()): THREE.Box3 {
    target.makeEmpty();
    for (const cp of this.controlPoints) {
      target.expandByPoint(cp.position);
    }
    return target;
  }

  get label(): string {
    return this._label;
  }

  setLabel(value: string): void {
    const trimmed = value.trim();
    if (trimmed === this._label) return;
    this._label = trimmed;
    this.emitChange();
  }

  get visible(): boolean {
    return this._visible;
  }

  setVisible(v: boolean): void {
    if (v === this._visible) return;
    this._visible = v;
    this.group.visible = v;
    // CSS2DRenderer doesn't honor ancestor visibility — it always recurses
    // into children and resets `element.style.display` based on each
    // CSS2DObject's OWN `.visible` flag. So toggling `group.visible` alone
    // hides the line/handles but leaves the readout label hanging on screen
    // because the renderer re-shows it every frame. Toggle both the
    // Object3D flag and the DOM display so the label disappears with the
    // rest of the annotation.
    this.group.traverse((node) => {
      const css = node as unknown as CSS2DLike;
      if (css.isCSS2DObject && css.element) {
        node.visible = v;
        css.element.style.display = v ? '' : 'none';
      }
    });
    this.emitChange();
  }

  get selected(): boolean {
    return this._selected;
  }

  /** Selection visual is owned by the subclass — override and call super. */
  setSelected(v: boolean): void {
    if (v === this._selected) return;
    this._selected = v;
    this.applySelectionStyle(v);
    this.emitChange();
  }

  protected applySelectionStyle(_selected: boolean): void {
    // Default: no extra visual. Subclasses override.
  }
}

function defaultLabelFor(kind: AnnotationKind): string {
  switch (kind) {
    case 'distance':
      return 'Distance';
    case 'angle':
      return 'Angle';
    case 'spline':
      return 'Spline';
    case 'note3d':
      return 'Note';
  }
}
