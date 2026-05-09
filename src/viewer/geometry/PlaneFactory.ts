import * as THREE from 'three';
import { nanoid } from 'nanoid';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import type { StageController } from '../stages/StageController';
import { Plane, type PlaneTemplate, type PlaneOrigin } from './Plane';
import { boxDiagonal, normalFromThreePoints, centroid } from './planeMath';

const MIN_SIZE = 5;

function defaultSize(stages: StageController, stageId: string): number {
  const stage = stages.getStage(stageId);
  if (!stage) return 80;
  const box = stage.getBoundingBox();
  if (box.isEmpty()) return 80;
  const diag = boxDiagonal(box);
  return Math.max(diag * 0.8, MIN_SIZE);
}

export interface FactoryDeps {
  stageId: string;
  stages: StageController;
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
    label: label ?? 'Plane',
    origin,
    size: defaultSize(deps.stages, deps.stageId),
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
    label: label ?? 'Plane',
    origin,
    size: defaultSize(deps.stages, deps.stageId),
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
  const stage = deps.stages.getStage(deps.stageId);
  const box = stage?.getBoundingBox() ?? new THREE.Box3();
  const center = box.isEmpty()
    ? new THREE.Vector3()
    : (() => {
        const c = new THREE.Vector3();
        box.getCenter(c);
        return c;
      })();

  let normal = new THREE.Vector3(0, 0, 1);
  if (template === 'XY') normal.set(0, 0, 1);
  else if (template === 'XZ') normal.set(0, 1, 0);
  else if (template === 'YZ') normal.set(1, 0, 0);
  else if (template === 'midsagittal') {
    // Standard medical convention: midsagittal divides left/right (X axis normal).
    normal.set(1, 0, 0);
  }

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
    size: defaultSize(deps.stages, deps.stageId),
    resolution: deps.resolution,
    disposal: deps.disposal,
  });
}

function defaultLabelForTemplate(t: PlaneTemplate): string {
  switch (t) {
    case 'XY':
      return 'Axial (XY)';
    case 'XZ':
      return 'Coronal (XZ)';
    case 'YZ':
      return 'Sagittal (YZ)';
    case 'midsagittal':
      return 'Midsagittal';
  }
}

// `centroid` is intentionally re-exported from planeMath for symmetry — kept
// here so consumers can import everything plane-related from one module.
export { centroid };
