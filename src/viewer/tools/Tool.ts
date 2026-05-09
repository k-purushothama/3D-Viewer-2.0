import type * as THREE from 'three';
import type { SceneManager } from '../core/SceneManager';
import type { StageController } from '../stages/StageController';
import type { AnnotationRegistry } from '../annotations/AnnotationRegistry';
import type { UndoStack } from '../history/UndoStack';
import type { EventBus } from '../core/EventBus';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import type { SceneObjectSelection } from '../selection/SceneObjectSelection';
import type { PlaneRegistry } from '../geometry/PlaneRegistry';
import type { SectionRegistry } from '../sections/SectionRegistry';

export type ToolId =
  | 'none'
  | 'distance'
  | 'angle'
  | 'spline'
  | 'note3d'
  | 'transform'
  | 'plane'
  | 'mirror'
  | 'section'
  | 'cut'
  | 'boolean';

export interface ToolEvents {
  draftStart: { id: ToolId };
  draftCancel: { id: ToolId };
  draftFinalize: { id: ToolId; annotationId: string };
  toolChange: { previous: ToolId; current: ToolId };
  [key: string]: unknown;
}

/**
 * Shared dependencies passed to every tool. The ToolManager owns the raycaster
 * and pointer; tools read from them.
 */
export interface ToolContext {
  manager: SceneManager;
  stages: StageController;
  annotations: AnnotationRegistry;
  sceneObjects: SceneObjectRegistry;
  selection: SceneObjectSelection;
  planes: PlaneRegistry;
  sections: SectionRegistry;
  raycaster: THREE.Raycaster;
  /** Normalized device coordinates, kept in sync by ToolManager. */
  pointer: THREE.Vector2;
  history: UndoStack;
  bus: EventBus<ToolEvents>;
}

export interface Tool {
  readonly id: ToolId;
  activate(ctx: ToolContext): void;
  deactivate(): void;
  onPointerMove(e: PointerEvent): boolean;
  onClick(e: PointerEvent): boolean;
  onPointerUp(e: PointerEvent): boolean;
  onDoubleClick(e: PointerEvent): boolean;
  onKeyDown(e: KeyboardEvent): boolean;
}
