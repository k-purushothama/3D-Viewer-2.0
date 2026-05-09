import * as THREE from 'three';
import { Annotation, type AnnotationInit, type SerializedAnnotation } from '../Annotation';
import { ControlPoint } from '../handles/ControlPoint';
import { ThickLine } from '../primitives/makeLine2';
import { makeNoteBubble, type NoteBubble } from '../primitives/makeLabel';
import type { DisposalRegistry } from '../../core/DisposalRegistry';

const COLOR_LEADER = 0xf37021;
const LEADER_OFFSET = 20; // initial world-unit offset along surface normal

export interface NoteInit extends AnnotationInit {
  position: THREE.Vector3;
  normal: THREE.Vector3 | null;
  sceneObjectId: string | null;
  text: string;
  /** When true, opens the bubble in editing mode immediately. */
  startEditing?: boolean;
  /** Optional pre-positioned bubble anchor (for re-creation/undo). */
  bubblePosition?: THREE.Vector3;
  resolution: THREE.Vector2;
  disposal: DisposalRegistry;
}

/**
 * Two-handle annotation:
 *   cps[0] = pin (snapped to surface, draggable to other surfaces)
 *   cps[1] = bubble anchor (free-floating, draggable anywhere)
 * The leader line connects them; the CSS2D bubble is parented to the bubble
 * anchor so it follows along.
 */
export class NoteAnnotation extends Annotation {
  private pin: ControlPoint;
  private anchor: ControlPoint;
  private leader: ThickLine;
  private bubble: NoteBubble;
  private _text: string;

  constructor(init: NoteInit) {
    super({ ...init, kind: 'note3d' });
    this._text = init.text;

    this.pin = new ControlPoint(
      {
        annotationId: this.id,
        pointIndex: 0,
        position: init.position,
        normal: init.normal,
        sceneObjectId: init.sceneObjectId,
      },
      init.disposal,
    );
    this.group.add(this.pin);

    // Bubble anchor — initial position is offset along the surface normal so
    // the bubble starts near (but not on top of) the pin.
    const initialAnchor =
      init.bubblePosition?.clone() ??
      init.position
        .clone()
        .addScaledVector(init.normal ?? new THREE.Vector3(0, 1, 0), LEADER_OFFSET);

    this.anchor = new ControlPoint(
      {
        annotationId: this.id,
        pointIndex: 1,
        position: initialAnchor,
        normal: null,
        sceneObjectId: null,
        freeFloating: true,
      },
      init.disposal,
    );
    this.group.add(this.anchor);

    this.leader = new ThickLine(
      {
        color: COLOR_LEADER,
        linewidth: 1.5,
        resolution: init.resolution,
        alwaysOnTop: true,
      },
      init.disposal,
    );
    this.leader.line.userData.annotationId = this.id;
    this.leader.line.userData.toolRaycast = 'select';
    this.group.add(this.leader.line);

    this.bubble = makeNoteBubble({
      initialText: init.text,
      startEditing: init.startEditing,
      onCommit: (text) => {
        this._text = text;
        this.emitChange();
      },
      onCancel: () => {
        this.emitChange();
      },
    });
    this.bubble.object.userData.annotationId = this.id;
    // Bubble lives on the anchor handle so dragging the anchor moves the bubble.
    this.anchor.add(this.bubble.object);

    this.refreshGeometry();
  }

  override get controlPoints(): ControlPoint[] {
    return [this.pin, this.anchor];
  }

  get text(): string {
    return this._text;
  }

  setText(text: string): void {
    if (text === this._text) return;
    this._text = text;
    this.bubble.setText(text);
    this.emitChange();
  }

  startEditing(): void {
    this.bubble.startEditing();
  }

  refreshGeometry(): void {
    this.leader.setPoints([this.pin.position, this.anchor.position]);
  }

  override applySelectionStyle(selected: boolean): void {
    this.bubble.setSelected(selected);
    this.pin.setSelected(selected);
    this.anchor.setSelected(selected);
  }

  override serialize(): SerializedAnnotation {
    return {
      id: this.id,
      kind: this.kind,
      stageId: this.stageId,
      label: this._label,
      createdAt: this.createdAt,
      points: [
        {
          position: [this.pin.position.x, this.pin.position.y, this.pin.position.z],
          normal: this.pin.surfaceNormal
            ? [
                this.pin.surfaceNormal.x,
                this.pin.surfaceNormal.y,
                this.pin.surfaceNormal.z,
              ]
            : null,
          sceneObjectId: this.pin.sceneObjectId,
        },
        {
          position: [
            this.anchor.position.x,
            this.anchor.position.y,
            this.anchor.position.z,
          ],
          normal: null,
          sceneObjectId: null,
        },
      ],
      extras: { text: this._text },
    };
  }

  override dispose(_registry: DisposalRegistry): void {
    this.bubble.dispose();
    this.leader.dispose();
    this.group.removeFromParent();
  }
}
