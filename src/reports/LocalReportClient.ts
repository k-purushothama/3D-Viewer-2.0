import { openDB, type IDBPDatabase } from 'idb';
import { nanoid } from 'nanoid';
import type { Report, ReportKind, ReportStatus } from './types';
import type { ReportClient } from './ReportClient';
import { detectReportKind, validateReportFile } from './fileValidation';
import {
  imageThumbnailFromBlob,
  pdfThumbnailFromBlob,
  placeholderThumbnail,
} from './thumbnails';

const DB_NAME = 'orthoplan-reports';
const DB_VERSION = 1;
const STORE = 'reports';

interface StoredReport {
  meta: Omit<Report, 'thumbnailUrl' | 'viewerUrl' | 'downloadUrl'>;
  originalBlob: Blob;
  thumbnailBlob: Blob | null;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'meta.id' });
          store.createIndex('byCase', 'meta.caseId');
        }
      },
    });
  }
  return dbPromise;
}

/**
 * IndexedDB-backed Reports store. Mirrors the API contract one-to-one so a
 * server-backed client can swap in without UI changes. PPT files are stored
 * as-is and surfaced for download — the browser can't run LibreOffice.
 */
export class LocalReportClient implements ReportClient {
  /** Track per-id object URLs so we can revoke them on delete / refresh. */
  private liveUrls = new Map<
    string,
    { thumbnail: string | null; viewer: string | null; download: string | null }
  >();

  async list(caseId: string): Promise<Report[]> {
    const db = await getDB();
    const rows = (await db.getAllFromIndex(
      STORE,
      'byCase',
      caseId,
    )) as StoredReport[];
    rows.sort(
      (a, b) =>
        new Date(b.meta.createdAt).getTime() -
        new Date(a.meta.createdAt).getTime(),
    );
    return rows.map((r) => this.attachUrls(r));
  }

  async get(_caseId: string, reportId: string): Promise<Report | null> {
    const db = await getDB();
    const row = (await db.get(STORE, reportId)) as StoredReport | undefined;
    if (!row) return null;
    return this.attachUrls(row);
  }

  async upload(input: {
    file: File;
    caseId: string;
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
  }): Promise<Report> {
    const { file, caseId, onProgress, signal } = input;
    const validation = validateReportFile(file);
    if (!validation.ok) {
      throw new Error(validation.message);
    }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const id = nanoid(12);
    const kind = validation.kind;
    const now = new Date().toISOString();

    // 1. Upload phase — fake the progress curve since IDB is synchronous.
    onProgress?.(0.05);
    await yieldToPaint();
    onProgress?.(0.25);
    await yieldToPaint();
    onProgress?.(0.5);

    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    // 2. Generate thumbnail + page count (the "conversion" phase).
    let thumbnailBlob: Blob | null = null;
    let pageCount: number | null = null;
    let status: ReportStatus = 'ready';
    let errorMessage: string | null = null;
    let viewerAvailable = true;

    try {
      if (kind === 'pdf') {
        const result = await pdfThumbnailFromBlob(file);
        thumbnailBlob = result.thumbnail;
        pageCount = result.pageCount;
      } else if (kind === 'image') {
        thumbnailBlob = await imageThumbnailFromBlob(file);
      } else {
        // PPT/PPTX — no in-browser conversion. Store as-is with a
        // placeholder thumbnail and flag the viewer as unavailable.
        thumbnailBlob = placeholderThumbnail('PPT');
        viewerAvailable = false;
        errorMessage =
          'PowerPoint preview requires the server backend. Use Download to open in PowerPoint.';
      }
    } catch (err) {
      status = 'failed';
      errorMessage =
        err instanceof Error ? err.message : 'Conversion failed';
    }

    onProgress?.(0.85);

    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const meta: StoredReport['meta'] = {
      id,
      caseId,
      fileName: file.name,
      kind,
      mimeType: file.type || mimeFromKind(kind),
      sizeBytes: file.size,
      status,
      pageCount,
      createdAt: now,
      errorMessage,
    };
    const stored: StoredReport = {
      meta,
      originalBlob: file,
      thumbnailBlob,
    };

    const db = await getDB();
    await db.put(STORE, stored);

    onProgress?.(1);

    const result = this.attachUrls(stored);
    // PPT case — viewerUrl null but we keep status='ready' so the row is
    // selectable; the viewer modal handles the "no preview" case.
    if (!viewerAvailable) {
      result.viewerUrl = null;
    }
    return result;
  }

  async delete(_caseId: string, reportId: string): Promise<void> {
    const db = await getDB();
    await db.delete(STORE, reportId);
    this.revokeUrls(reportId);
  }

  async retry(caseId: string, reportId: string): Promise<Report> {
    // Re-run thumbnail generation for failed reports.
    const db = await getDB();
    const row = (await db.get(STORE, reportId)) as StoredReport | undefined;
    if (!row) throw new Error('Report not found');

    const file = row.originalBlob;
    const kind = row.meta.kind;
    let thumbnailBlob: Blob | null = null;
    let pageCount: number | null = null;
    let errorMessage: string | null = null;
    let status: ReportStatus = 'ready';

    try {
      if (kind === 'pdf') {
        const r = await pdfThumbnailFromBlob(file);
        thumbnailBlob = r.thumbnail;
        pageCount = r.pageCount;
      } else if (kind === 'image') {
        thumbnailBlob = await imageThumbnailFromBlob(file);
      } else {
        thumbnailBlob = placeholderThumbnail('PPT');
        errorMessage =
          'PowerPoint preview requires the server backend. Use Download to open in PowerPoint.';
      }
    } catch (err) {
      status = 'failed';
      errorMessage = err instanceof Error ? err.message : 'Retry failed';
    }

    const updated: StoredReport = {
      meta: {
        ...row.meta,
        status,
        pageCount,
        errorMessage,
      },
      originalBlob: row.originalBlob,
      thumbnailBlob,
    };
    await db.put(STORE, updated);
    this.revokeUrls(reportId);
    return this.attachUrls(updated);
  }

  /** Build object URLs for the row, caching them so React keys stay stable. */
  private attachUrls(row: StoredReport): Report {
    let urls = this.liveUrls.get(row.meta.id);
    if (!urls) {
      urls = { thumbnail: null, viewer: null, download: null };
      this.liveUrls.set(row.meta.id, urls);
    }
    if (!urls.thumbnail && row.thumbnailBlob) {
      urls.thumbnail = URL.createObjectURL(row.thumbnailBlob);
    }
    if (!urls.viewer && row.meta.kind !== 'ppt') {
      urls.viewer = URL.createObjectURL(row.originalBlob);
    }
    if (!urls.download) {
      urls.download = URL.createObjectURL(row.originalBlob);
    }
    return {
      ...row.meta,
      thumbnailUrl: urls.thumbnail,
      viewerUrl: urls.viewer,
      downloadUrl: urls.download,
    };
  }

  private revokeUrls(reportId: string): void {
    const urls = this.liveUrls.get(reportId);
    if (!urls) return;
    if (urls.thumbnail) URL.revokeObjectURL(urls.thumbnail);
    if (urls.viewer) URL.revokeObjectURL(urls.viewer);
    if (urls.download) URL.revokeObjectURL(urls.download);
    this.liveUrls.delete(reportId);
  }

  /** Drop all live object URLs (e.g. on app teardown). */
  dispose(): void {
    for (const [id] of this.liveUrls) this.revokeUrls(id);
  }
}

function mimeFromKind(kind: ReportKind): string {
  if (kind === 'pdf') return 'application/pdf';
  if (kind === 'image') return 'image/jpeg';
  return 'application/vnd.ms-powerpoint';
}

function yieldToPaint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}
