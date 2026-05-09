import type { ReportClient } from './ReportClient';
import type { ReportRegistry } from './ReportRegistry';
import type { Report } from './types';
import { validateReportFile } from './fileValidation';

export interface UploadHandle {
  fileName: string;
  reportId: string | null;
  promise: Promise<Report>;
  cancel: () => void;
  /** Subscribe to progress (0..1) for THIS upload. */
  onProgress: (fn: (pct: number) => void) => () => void;
}

/**
 * Concurrent-limited uploader. Caller passes a list of files; the pipeline
 * runs at most `parallelism` at a time and resolves each into a Report
 * registered in the registry.
 */
export class UploadPipeline {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(
    private client: ReportClient,
    private registry: ReportRegistry,
    private parallelism: number = 2,
  ) {}

  start(input: { file: File; caseId: string }): UploadHandle {
    const { file, caseId } = input;
    const controller = new AbortController();
    const subscribers = new Set<(pct: number) => void>();
    let lastProgress = 0;
    const emit = (pct: number) => {
      lastProgress = pct;
      for (const fn of subscribers) fn(pct);
    };

    const handle: Partial<UploadHandle> = {
      fileName: file.name,
      reportId: null,
      cancel: () => controller.abort(),
      onProgress: (fn) => {
        subscribers.add(fn);
        if (lastProgress > 0) fn(lastProgress);
        return () => subscribers.delete(fn);
      },
    };

    const validation = validateReportFile(file);

    const run = async (): Promise<Report> => {
      if (!validation.ok) {
        throw new Error(validation.message);
      }
      try {
        const report = await this.client.upload({
          file,
          caseId,
          onProgress: emit,
          signal: controller.signal,
        });
        handle.reportId = report.id;
        this.registry.add(report);
        return report;
      } finally {
        this.active--;
        const next = this.queue.shift();
        if (next) next();
      }
    };

    const promise = new Promise<Report>((resolve, reject) => {
      const exec = () => {
        this.active++;
        run().then(resolve, reject);
      };
      if (this.active < this.parallelism) {
        exec();
      } else {
        this.queue.push(exec);
      }
    });

    handle.promise = promise;
    return handle as UploadHandle;
  }
}
