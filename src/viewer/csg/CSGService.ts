import * as THREE from 'three';
import { wrap, type Remote } from 'comlink';
import CsgWorker from './csg.worker.ts?worker';
import type {
  BooleanOp,
  BooleanRequest,
  BooleanResult,
  CSGApi,
} from './csgApi';
import type { ParsedGeometryPayload } from '../loaders/types';

export type CSGNoticeKind = 'error' | 'warning' | 'info';
export type CSGNoticeFn = (
  message: string,
  kind: CSGNoticeKind,
) => void;

export interface CSGServiceOptions {
  /** Per-call timeout in ms. Default 60_000. */
  timeoutMs?: number;
  /** Notification sink — surface user-visible failures (timeout, crash). */
  onNotice?: CSGNoticeFn;
}

const DEFAULT_TIMEOUT_MS = 60_000;

/**
 * Main-thread orchestrator for CSG ops.
 *
 * Robustness:
 *   - Each booleanOp races against a configurable timeout (default 60s).
 *     On timeout, the worker is terminated and a fresh one spawned so
 *     subsequent ops don't pile up on a hung worker.
 *   - Worker `error` and `messageerror` events also trigger a respawn.
 *   - The `onNotice` callback (passed by ViewerProvider) lets us surface
 *     incidents as toasts without coupling the engine to React.
 */
export class CSGService {
  private worker!: Worker;
  private api!: Remote<CSGApi>;
  private latestId = 0;
  private disposed = false;
  private timeoutMs: number;
  private onNotice?: CSGNoticeFn;

  constructor(options: CSGServiceOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.onNotice = options.onNotice;
    this.spawnWorker();
  }

  private spawnWorker(): void {
    this.worker = new CsgWorker();
    this.worker.addEventListener('error', this.handleWorkerError);
    this.worker.addEventListener('messageerror', this.handleWorkerError);
    this.api = wrap<CSGApi>(this.worker);
  }

  private respawnWorker(): void {
    if (this.disposed) return;
    try {
      this.worker.removeEventListener('error', this.handleWorkerError);
      this.worker.removeEventListener('messageerror', this.handleWorkerError);
      this.worker.terminate();
    } catch {
      /* noop */
    }
    this.spawnWorker();
  }

  private handleWorkerError = (e: Event): void => {
    if (this.disposed) return;
    const msg =
      e instanceof ErrorEvent && e.message ? e.message : 'unknown error';
    if (typeof console !== 'undefined') {
      console.error('[CSGService] Worker crashed:', msg);
    }
    this.onNotice?.(`CSG worker crashed (${msg}) — restarting.`, 'error');
    this.respawnWorker();
  };

  nextOpId(): string {
    this.latestId += 1;
    return `op-${this.latestId}`;
  }

  /**
   * Run a boolean op with a timeout. On timeout the worker is killed and
   * respawned, and the call resolves with `{ ok: false, reason: 'timed out' }`.
   */
  async booleanOp(request: BooleanRequest): Promise<BooleanResult> {
    if (this.disposed) {
      return { ok: false, opId: request.opId, reason: 'CSGService disposed' };
    }

    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<BooleanResult>((resolve) => {
      timeoutHandle = setTimeout(() => {
        resolve({
          ok: false,
          opId: request.opId,
          reason: `Operation timed out after ${Math.round(this.timeoutMs / 1000)}s`,
        });
      }, this.timeoutMs);
    });

    const opPromise = (async (): Promise<BooleanResult> => {
      try {
        return await this.api.booleanOp(request);
      } catch (err) {
        return {
          ok: false,
          opId: request.opId,
          reason: err instanceof Error ? err.message : String(err),
        };
      }
    })();

    const result = await Promise.race([opPromise, timeoutPromise]);
    if (timeoutHandle !== null) clearTimeout(timeoutHandle);

    if (!result.ok && /timed out/i.test(result.reason)) {
      this.onNotice?.(
        'Boolean operation timed out — worker restarted. Try simpler meshes.',
        'error',
      );
      this.respawnWorker();
    }

    return result;
  }

  setOnNotice(fn: CSGNoticeFn | undefined): void {
    this.onNotice = fn;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.worker.removeEventListener('error', this.handleWorkerError);
      this.worker.removeEventListener('messageerror', this.handleWorkerError);
      this.worker.terminate();
    } catch {
      /* noop */
    }
  }
}

/**
 * Serialize an existing main-thread BufferGeometry into the worker-compatible
 * payload format. Used by tools to ship operand geometry off-main.
 */
export function geometryToPayload(
  geometry: THREE.BufferGeometry,
  fileName: string,
): ParsedGeometryPayload {
  const posAttr = geometry.getAttribute('position') as
    | THREE.BufferAttribute
    | undefined;
  if (!posAttr) {
    throw new Error('Geometry has no position attribute');
  }
  const positions = new Float32Array(posAttr.array as ArrayLike<number>);
  const normalAttr = geometry.getAttribute('normal') as
    | THREE.BufferAttribute
    | undefined;
  const normals = normalAttr
    ? new Float32Array(normalAttr.array as ArrayLike<number>)
    : null;
  let indices: Uint32Array | null = null;
  if (geometry.index) {
    indices = new Uint32Array(geometry.index.array as ArrayLike<number>);
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const triangleCount = indices
    ? indices.length / 3
    : positions.length / 9;
  return {
    positions,
    normals,
    indices,
    uvs: null,
    boundingBox: {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    },
    triangleCount,
    fileName,
    partName: null,
  };
}

export type { BooleanOp };
