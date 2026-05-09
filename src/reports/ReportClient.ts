import type { Report } from './types';

/**
 * Abstract API surface for talking to the reports backend.
 * `LocalReportClient` (default) backs everything with IndexedDB so the app
 * works without a server. Swap for `ApiReportClient` (calling the spec's
 * REST routes) when the real backend is available — the rest of the
 * frontend is unaware of which client it uses.
 */
export interface ReportClient {
  list(caseId: string): Promise<Report[]>;
  get(caseId: string, reportId: string): Promise<Report | null>;
  /**
   * Single-call upload. The implementation may internally do presign → PUT
   * → notify. `onProgress(0..1)` is called repeatedly. AbortSignal cancels.
   */
  upload(input: {
    file: File;
    caseId: string;
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
  }): Promise<Report>;
  delete(caseId: string, reportId: string): Promise<void>;
  retry(caseId: string, reportId: string): Promise<Report>;
}
