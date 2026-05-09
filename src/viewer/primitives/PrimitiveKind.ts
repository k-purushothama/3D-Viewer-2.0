/**
 * Discriminated union of supported primitive shapes.
 * Each variant carries the shape's parametric definition.
 */

export type PrimitiveKind =
  | 'sphere'
  | 'box'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'capsule';

export interface SphereParams {
  kind: 'sphere';
  radius: number;
  widthSegments: number;
  heightSegments: number;
}

export interface BoxParams {
  kind: 'box';
  width: number;
  height: number;
  depth: number;
  widthSegments: number;
  heightSegments: number;
  depthSegments: number;
}

export interface CylinderParams {
  kind: 'cylinder';
  radiusTop: number;
  radiusBottom: number;
  height: number;
  radialSegments: number;
  heightSegments: number;
  openEnded: boolean;
}

export interface ConeParams {
  kind: 'cone';
  radius: number;
  height: number;
  radialSegments: number;
  heightSegments: number;
  openEnded: boolean;
}

export interface TorusParams {
  kind: 'torus';
  radius: number;
  tube: number;
  radialSegments: number;
  tubularSegments: number;
}

export interface CapsuleParams {
  kind: 'capsule';
  radius: number;
  length: number;
  capSegments: number;
  radialSegments: number;
}

export type PrimitiveParams =
  | SphereParams
  | BoxParams
  | CylinderParams
  | ConeParams
  | TorusParams
  | CapsuleParams;

export const PRIMITIVE_DEFAULTS: Record<PrimitiveKind, PrimitiveParams> = {
  sphere: { kind: 'sphere', radius: 20, widthSegments: 32, heightSegments: 16 },
  box: {
    kind: 'box',
    width: 30,
    height: 30,
    depth: 30,
    widthSegments: 1,
    heightSegments: 1,
    depthSegments: 1,
  },
  cylinder: {
    kind: 'cylinder',
    radiusTop: 15,
    radiusBottom: 15,
    height: 40,
    radialSegments: 32,
    heightSegments: 1,
    openEnded: false,
  },
  cone: {
    kind: 'cone',
    radius: 15,
    height: 40,
    radialSegments: 32,
    heightSegments: 1,
    openEnded: false,
  },
  torus: {
    kind: 'torus',
    radius: 25,
    tube: 8,
    radialSegments: 24,
    tubularSegments: 24,
  },
  capsule: {
    kind: 'capsule',
    radius: 12,
    length: 30,
    capSegments: 16,
    radialSegments: 24,
  },
};

export const PRIMITIVE_LABELS: Record<PrimitiveKind, string> = {
  sphere: 'Sphere',
  box: 'Box',
  cylinder: 'Cylinder',
  cone: 'Cone',
  torus: 'Torus',
  capsule: 'Capsule',
};

/**
 * Clamp parameters so primitives never collapse to zero / negative dimensions.
 * Caller passes the kind plus a partial mutation; this returns the merged-and-
 * clamped result.
 */
export function clampPrimitiveParams(
  current: PrimitiveParams,
  next: Partial<PrimitiveParams>,
): PrimitiveParams {
  const merged = { ...current, ...next } as PrimitiveParams;
  switch (merged.kind) {
    case 'sphere':
      merged.radius = clamp(merged.radius, 1, 1000);
      merged.widthSegments = clampInt(merged.widthSegments, 6, 128);
      merged.heightSegments = clampInt(merged.heightSegments, 4, 64);
      return merged;
    case 'box':
      merged.width = clamp(merged.width, 1, 2000);
      merged.height = clamp(merged.height, 1, 2000);
      merged.depth = clamp(merged.depth, 1, 2000);
      merged.widthSegments = clampInt(merged.widthSegments, 1, 32);
      merged.heightSegments = clampInt(merged.heightSegments, 1, 32);
      merged.depthSegments = clampInt(merged.depthSegments, 1, 32);
      return merged;
    case 'cylinder':
      merged.radiusTop = clamp(merged.radiusTop, 0, 1000);
      merged.radiusBottom = clamp(merged.radiusBottom, 0, 1000);
      merged.height = clamp(merged.height, 1, 2000);
      merged.radialSegments = clampInt(merged.radialSegments, 3, 128);
      merged.heightSegments = clampInt(merged.heightSegments, 1, 64);
      return merged;
    case 'cone':
      merged.radius = clamp(merged.radius, 1, 1000);
      merged.height = clamp(merged.height, 1, 2000);
      merged.radialSegments = clampInt(merged.radialSegments, 3, 128);
      merged.heightSegments = clampInt(merged.heightSegments, 1, 64);
      return merged;
    case 'torus':
      merged.radius = clamp(merged.radius, 1, 1000);
      merged.tube = clamp(merged.tube, 1, merged.radius);
      merged.radialSegments = clampInt(merged.radialSegments, 3, 64);
      merged.tubularSegments = clampInt(merged.tubularSegments, 6, 128);
      return merged;
    case 'capsule':
      merged.radius = clamp(merged.radius, 1, 1000);
      merged.length = clamp(merged.length, 1, 2000);
      merged.capSegments = clampInt(merged.capSegments, 4, 64);
      merged.radialSegments = clampInt(merged.radialSegments, 6, 128);
      return merged;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampInt(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}
