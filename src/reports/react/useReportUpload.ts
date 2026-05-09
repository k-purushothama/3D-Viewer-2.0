import { useCallback, useEffect, useMemo, useRef } from 'react';
import { create } from 'zustand';
import type { UploadPipeline } from '../uploadPipeline';
import type { UploadProgressEntry } from '../types';
import { nanoid } from 'nanoid';
import { toast } from '@/store';
import {
  filterSupportedReportFiles,
  validateReportFile,
} from '../fileValidation';

interface UploadState {
  /** Map<localId, entry> — localId is a frontend-only handle for the row. */
  entries: Map<string, UploadProgressEntry & { localId: string }>;
  add: (entry: UploadProgressEntry & { localId: string }) => void;
  patch: (localId: string, patch: Partial<UploadProgressEntry>) => void;
  remove: (localId: string) => void;
  clearCompleted: () => void;
}

const useUploadStore = create<UploadState>((set) => ({
  entries: new Map(),
  add: (entry) =>
    set((s) => {
      const next = new Map(s.entries);
      next.set(entry.localId, entry);
      return { entries: next };
    }),
  patch: (localId, patch) =>
    set((s) => {
      const cur = s.entries.get(localId);
      if (!cur) return s;
      const next = new Map(s.entries);
      next.set(localId, { ...cur, ...patch });
      return { entries: next };
    }),
  remove: (localId) =>
    set((s) => {
      const next = new Map(s.entries);
      next.delete(localId);
      return { entries: next };
    }),
  clearCompleted: () =>
    set((s) => {
      const next = new Map<string, UploadProgressEntry & { localId: string }>();
      for (const [id, e] of s.entries) {
        if (e.status !== 'ready' && e.status !== 'failed') next.set(id, e);
      }
      return { entries: next };
    }),
}));

export function useReportUploads(): {
  entries: Array<UploadProgressEntry & { localId: string }>;
  clearCompleted: () => void;
  remove: (localId: string) => void;
} {
  // Subscribe to the raw Map ref (stable until a setter creates a new one).
  // Deriving Array.from inside the selector returns a fresh array each render
  // and breaks Zustand's identity check, looping forever.
  const map = useUploadStore((s) => s.entries);
  const entries = useMemo(() => Array.from(map.values()), [map]);
  const clearCompleted = useUploadStore((s) => s.clearCompleted);
  const remove = useUploadStore((s) => s.remove);
  return { entries, clearCompleted, remove };
}

/**
 * Returns an `upload(files)` callable that:
 *   - filters to supported file types (toasts on rejected)
 *   - validates size/empty (toasts on invalid)
 *   - pushes per-file rows into the shared upload store
 *   - runs them through the pipeline
 *
 * Accepts a File[] or a FileList.
 */
export function useReportUploader(
  pipeline: UploadPipeline | null,
  caseId: string,
): (files: ArrayLike<File>) => void {
  const add = useUploadStore((s) => s.add);
  const patch = useUploadStore((s) => s.patch);
  const upload = useCallback(
    (files: ArrayLike<File>) => {
      if (!pipeline) return;
      const supported = filterSupportedReportFiles(files);
      const skipped = files.length - supported.length;
      if (skipped > 0) {
        toast.warning(
          `Skipped ${skipped} file${skipped === 1 ? '' : 's'} — only PPT, PPTX, PDF, JPG, and PNG are supported.`,
        );
      }
      for (const file of supported) {
        const validation = validateReportFile(file);
        if (!validation.ok) {
          toast.error(validation.message);
          continue;
        }
        const localId = nanoid(8);
        const initial: UploadProgressEntry & { localId: string } = {
          localId,
          fileName: file.name,
          reportId: null,
          progress: 0,
          status: 'uploading',
          errorMessage: null,
        };
        add(initial);
        const handle = pipeline.start({ file, caseId });
        const offProgress = handle.onProgress((pct) => {
          const status = pct < 0.5 ? 'uploading' : 'converting';
          patch(localId, { progress: pct, status });
        });
        patch(localId, { cancel: handle.cancel });
        handle.promise
          .then((report) => {
            offProgress();
            patch(localId, {
              progress: 1,
              status: report.status,
              reportId: report.id,
              errorMessage: report.errorMessage,
            });
            if (report.status === 'ready') {
              toast.success(`${report.fileName} uploaded.`);
            } else if (report.status === 'failed') {
              toast.error(
                `${report.fileName}: ${report.errorMessage ?? 'Upload failed'}`,
              );
            }
          })
          .catch((err: Error) => {
            offProgress();
            const isAbort = err.name === 'AbortError';
            patch(localId, {
              status: 'failed',
              errorMessage: isAbort ? 'Cancelled' : err.message,
            });
            if (!isAbort) toast.error(`${file.name}: ${err.message}`);
          });
      }
    },
    [pipeline, caseId, add, patch],
  );
  return upload;
}

/** Auto-clears completed entries 3s after the last upload finishes. */
export function useAutoClearUploads(): void {
  const entries = useUploadStore((s) => s.entries);
  const clearCompleted = useUploadStore((s) => s.clearCompleted);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const list = Array.from(entries.values());
    if (list.length === 0) return;
    const allDone = list.every(
      (e) => e.status === 'ready' || e.status === 'failed',
    );
    if (!allDone) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      clearCompleted();
      timerRef.current = null;
    }, 3000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [entries, clearCompleted]);
}
