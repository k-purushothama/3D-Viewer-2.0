export type SupportedExt = 'stl' | 'obj' | '3mf';

export interface ParsedGeometryPayload {
  positions: Float32Array;
  normals: Float32Array | null;
  indices: Uint32Array | null;
  uvs: Float32Array | null;
  boundingBox: { min: [number, number, number]; max: [number, number, number] };
  triangleCount: number;
  fileName: string;
  partName?: string | null;
}

export interface ParsedMultiPayload {
  parts: ParsedGeometryPayload[];
}

export interface LoadErrorReason {
  unsupported: 'unsupported';
  parseFailed: 'parse-failed';
  tooLarge: 'too-large';
  empty: 'empty';
}

export type LoadErrorCode = 'unsupported' | 'parse-failed' | 'too-large' | 'empty';

export interface LoadError {
  ok: false;
  fileName: string;
  reason: LoadErrorCode;
  message: string;
}

export interface LoadOk<T> {
  ok: true;
  fileName: string;
  objects: T[];
}

export type LoadOutcome<T> = LoadOk<T> | LoadError;
