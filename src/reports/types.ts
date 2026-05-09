export type ReportKind = 'ppt' | 'pdf' | 'image';

export type ReportStatus =
  | 'queued'
  | 'uploading'
  | 'converting'
  | 'ready'
  | 'failed';

export interface Report {
  id: string;
  caseId: string;
  fileName: string;
  kind: ReportKind;
  mimeType: string;
  sizeBytes: number;
  status: ReportStatus;
  /** Object URL for a thumbnail. Present once status === 'ready'. */
  thumbnailUrl: string | null;
  /** Object URL for the renderable file (PDF or image). Null for PPT until conversion. */
  viewerUrl: string | null;
  /** Original-file object URL — always available. Used by the download button. */
  downloadUrl: string | null;
  pageCount: number | null;
  createdAt: string; // ISO 8601
  errorMessage: string | null;
}

export interface UploadProgressEntry {
  fileName: string;
  reportId: string | null;
  /** 0..1 */
  progress: number;
  status: ReportStatus;
  errorMessage: string | null;
  /** Cancel callback for this upload — wired to the AbortController. */
  cancel?: () => void;
}
