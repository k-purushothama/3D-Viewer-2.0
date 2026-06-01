import * as THREE from 'three';
import { nanoid } from 'nanoid';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import type { StageRegistry } from '../stages/StageRegistry';
import { Plane, type PlaneTemplate, type PlaneOrigin } from './Plane';
import { normalFromThreePoints, centroid } from './planeMath';

const MIN_SIZE = 5;
const DEFAULT_SIZE = 75;

function defaultSize(_stages: StageRegistry, _stageId: string): number {
  // Default 75mm square — a comfortable starting size that doesn't overwhelm
  // the viewport. The user can resize width/height independently in edit mode.
  return DEFAULT_SIZE;
}

void MIN_SIZE; // kept exported in name for future min-size clamping

/**
 * Per-session counter so newly created planes get unique sequential names
 * like "Plane 1", "Plane 2"… The counter only ever increases — deleting a
 * plane doesn't free its number, which keeps undo/redo deterministic.
 */
let planeNameCounter = 0;
function nextPlaneLabel(): string {
  planeNameCounter += 1;
  return `Plane ${planeNameCounter}`;
}

export interface FactoryDeps {
  stageId: string;
  stages: StageRegistry;
  resolution: THREE.Vector2;
  disposal: DisposalRegistry;
}

/** From three surface points (P1, P2, P3). Returns null if collinear. */
export function planeFromThreePoints(
  deps: FactoryDeps,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  label?: string,
): Plane | null {
  if (!normalFromThreePoints(p1, p2, p3)) return null;
  const origin: PlaneOrigin = {
    kind: 'three-points',
    p1: p1.clone(),
    p2: p2.clone(),
    p3: p3.clone(),
  };
  return new Plane({
    id: nanoid(10),
    stageId: deps.stageId,
    label: label ?? nextPlaneLabel(),
    origin,
    width: defaultSize(deps.stages, deps.stageId),
    height: defaultSize(deps.stages, deps.stageId),
    resolution: deps.resolution,
    disposal: deps.disposal,
  });
}

/** From two in-plane points + a normal. */
export function planeFromTwoPointsAndNormal(
  deps: FactoryDeps,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  normal: THREE.Vector3,
  label?: string,
): Plane {
  const origin: PlaneOrigin = {
    kind: 'two-points-normal',
    p1: p1.clone(),
    p2: p2.clone(),
    normal: normal.clone().normalize(),
  };
  return new Plane({
    id: nanoid(10),
    stageId: deps.stageId,
    label: label ?? nextPlaneLabel(),
    origin,
    width: defaultSize(deps.stages, deps.stageId),
    height: defaultSize(deps.stages, deps.stageId),
    resolution: deps.resolution,
    disposal: deps.disposal,
  });
}

/** From a named template, fitted to the active stage's bounding box. */
export function planeFromTemplate(
  deps: FactoryDeps,
  template: PlaneTemplate,
  label?: string,
): Plane {
  const box = deps.stages.getActiveBoundingBox();
  const center = box.isEmpty()
    ? new THREE.Vector3()
    : (() => {
        const c = new THREE.Vector3();
        box.getCenter(c);
        return c;
      })();

  let normal = new THREE.Vector3(0, 0, 1);
  if (template === 'axial') normal.set(0, 0, 1);          // separates sup/inf
  else if (template === 'coronal') normal.set(0, 1, 0);   // separates ant/post
  else if (template === 'sagittal') normal.set(1, 0, 0);  // separates L/R

  const origin: PlaneOrigin = {
    kind: 'template',
    template,
    point: center.clone(),
    normal: normal.clone(),
  };
  return new Plane({
    id: nanoid(10),
    stageId: deps.stageId,
    label: label ?? defaultLabelForTemplate(template),
    origin,
    width: defaultSize(deps.stages, deps.stageId),
    height: defaultSize(deps.stages, deps.stageId),
    resolution: deps.resolution,
    disposal: deps.disposal,
  });
}

function defaultLabelForTemplate(t: PlaneTemplate): string {
  switch (t) {
    case 'axial':
      return 'Axial';
    case 'coronal':
      return 'Coronal';
    case 'sagittal':
      return 'Sagittal';
  }
}

// `centroid` is intentionally re-exported from planeMath for symmetry — kept
// here so consumers can import everything plane-related from one module.
export { centroid };
