import type { ParsedGeometryPayload } from '../loaders/types';

export type BooleanOp = 'union' | 'subtract' | 'intersect';

export interface BooleanRequest {
  /** Unique id so the caller can ignore stale results when previewing. */
  opId: string;
  a: ParsedGeometryPayload;
  /** 16-element column-major matrix; mesh.matrix.toArray() format. */
  aMatrix: number[];
  b: ParsedGeometryPayload;
  bMatrix: number[];
  op: BooleanOp;
}

export interface BooleanResultOk {
  ok: true;
  opId: string;
  payload: ParsedGeometryPayload;
  /** Cheap edge-count watertight estimate for each input. Caller may surface as warnings. */
  preflight: {
    aWatertight: boolean;
    bWatertight: boolean;
    aBoundaryEdges: number;
    bBoundaryEdges: number;
  };
}

export interface BooleanResultErr {
  ok: false;
  opId: string;
  reason: string;
}

export type BooleanResult = BooleanResultOk | BooleanResultErr;

export interface CSGApi {
  booleanOp(request: BooleanRequest): Promise<BooleanResult>;
}
