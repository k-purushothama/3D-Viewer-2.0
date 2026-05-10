import type * as THREE from 'three';

export type CameraMode = 'perspective' | 'orthographic';

export type NamedView =
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'iso';

export interface ViewerEvents {
  ready: void;
  resize: { width: number; height: number };
  cameraChange: { position: THREE.Vector3; target: THREE.Vector3 };
  cameraModeChange: { mode: CameraMode };
  /** Emitted by StageRegistry when active stage changes. */
  stageChange: { previous: string | null; current: string };
  /** Emitted when stages are created/removed/renamed/reordered. */
  stagesChanged: void;
  /** Emitted when membership on a stage changes. */
  stageMembersChanged: { stageId: string };
  rendered: { renderTime: number };
  disposed: void;
  // Index signature so this satisfies `Record<string, unknown>` for the EventBus generic.
  [key: string]: unknown;
}

export interface StageInit {
  id: string;
  label: string;
  protected?: boolean;
}

export interface ViewerOptions {
  canvas: HTMLCanvasElement;
  initialStages?: StageInit[];
  showGrid?: boolean;
  showAxes?: boolean;
  initialCameraMode?: CameraMode;
}
