import { wrap, type Remote } from 'comlink';
import { nanoid } from 'nanoid';
import ParsersWorker from './parsers.worker.ts?worker';

import type { SceneManager } from '../core/SceneManager';
import type { StageRegistry } from '../stages/StageRegistry';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import { SceneObject } from '../scene/SceneObject';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';

import type { ParserApi } from './parserApi';
import type { ParsedMultiPayload, LoadOutcome, LoadError } from './types';
import { buildMeshFromPayload } from './meshFactory';
import { nextColor } from './colorPalette';
import { validateFile, detectExtension } from './fileTypes';

export interface LoadFilesOptions {
  stageId: string;
  collectionId: string;
  /** Default true — fits camera to active stage when registry was empty before load. */
  fitOnFirstLoad?: boolean;
  /** Optional progress callbacks for surfacing a loader in the UI. */
  onFileStart?: (file: File, index: number, total: number) => void;
  onFileEnd?: (file: File, index: number, total: number) => void;
}

export class LoaderService {
  private worker: Worker;
  private api: Remote<ParserApi>;
  private colorCounter = 0;
  private disposed = false;

  constructor(
    private sceneManager: SceneManager,
    private _stages: StageRegistry,
    private registry: SceneObjectRegistry,
    private disposal: DisposalRegistry,
  ) {
    this.worker = new ParsersWorker();
    this.api = wrap<ParserApi>(this.worker);
  }

  /**
   * Loads multiple files into a target stage/collection. Files are processed
   * serially through the worker so memory doesn't spike on big batches.
   * Returns one result per file — a parse failure on one file does NOT abort
   * the batch.
   */
  async loadFiles(
    files: File[],
    options: LoadFilesOptions,
  ): Promise<LoadOutcome<SceneObject>[]> {
    if (this.disposed) return [];

    const wasEmpty =
      this.registry.countByStage(options.stageId) === 0;
    const results: LoadOutcome<SceneObject>[] = [];

    for (let i = 0; i < files.length; i++) {
      if (this.disposed) break;
      const file = files[i]!;
      options.onFileStart?.(file, i, files.length);
      const outcome = await this.loadOne(file, options);
      results.push(outcome);
      options.onFileEnd?.(file, i, files.length);
    }

    const fitOnFirstLoad = options.fitOnFirstLoad ?? true;
    const anyAdded = results.some((r) => r.ok && r.objects.length > 0);
    if (fitOnFirstLoad && wasEmpty && anyAdded) {
      // First objects in the stage — frame from anterior (front) view.
      this.sceneManager.fitToActiveStage('front', 1.4);
    } else if (anyAdded) {
      this.sceneManager.requestRender();
    }

    return results;
  }

  private async loadOne(
    file: File,
    options: LoadFilesOptions,
  ): Promise<LoadOutcome<SceneObject>> {
    const validation = validateFile(file);
    if (!validation.ok) {
      return this.errResult(file, validation.reason, validation.message);
    }
    const ext = validation.ext;
    try {
      let payload: ParsedMultiPayload;
      if (ext === 'stl') {
        const buf = await file.arrayBuffer();
        payload = await this.api.parseSTL(buf, file.name);
      } else if (ext === 'obj') {
        const text = await file.text();
        payload = await this.api.parseOBJ(text, file.name);
      } else {
        const buf = await file.arrayBuffer();
        payload = await this.api.parse3MF(buf, file.name);
      }

      const objects: SceneObject[] = [];
      for (const part of payload.parts) {
        const color = nextColor(this.colorCounter++);
        const mesh = buildMeshFromPayload(part, color, this.disposal);

        const displayName = part.partName
          ? `${file.name} – ${part.partName}`
          : file.name;

        const obj = new SceneObject({
          id: nanoid(10),
          fileName: displayName,
          ext,
          mesh,
          stageId: options.stageId,
          collectionId: options.collectionId,
          triangleCount: part.triangleCount,
          initialColor: color,
          onMutate: this.registry.onObjectMutate,
        });
        this.registry.add(obj);
        objects.push(obj);
      }

      return { ok: true, fileName: file.name, objects };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return this.errResult(file, 'parse-failed', message);
    }
  }

  private errResult(
    file: File,
    reason: LoadError['reason'],
    message: string,
  ): LoadError {
    console.error(`[LoaderService] ${file.name}: ${reason} — ${message}`);
    return { ok: false, fileName: file.name, reason, message };
  }

  /** Filter a FileList / DataTransfer to supported extensions. */
  static filterSupported(files: ArrayLike<File>): File[] {
    const out: File[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i]!;
      if (detectExtension(f.name)) out.push(f);
    }
    return out;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.worker.terminate();
  }
}
