import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useParams } from 'react-router-dom';
import { LocalReportClient } from '@/reports/LocalReportClient';
import type { ReportClient } from '@/reports/ReportClient';
import { ReportRegistry } from '@/reports/ReportRegistry';
import { UploadPipeline } from '@/reports/uploadPipeline';
import { toast } from '@/store';
import {
  filterSupportedReportFiles,
  validateReportFile,
} from '@/reports/fileValidation';

interface ReportsContextValue {
  /** Stable per-mount instances. */
  client: ReportClient;
  registry: ReportRegistry;
  pipeline: UploadPipeline;
  /** Active case id, derived from the route (`/case/:id`). */
  caseId: string;
  /** True while the initial list-fetch is running. */
  loading: boolean;
}

const ReportsContext = createContext<ReportsContextValue | null>(null);

export function useReportsContext(): ReportsContextValue {
  const ctx = useContext(ReportsContext);
  if (!ctx) {
    throw new Error('useReportsContext must be used inside <ReportsProvider>');
  }
  return ctx;
}

export function ReportsProvider({ children }: { children: ReactNode }) {
  const params = useParams<{ id?: string }>();
  const caseId = params.id ?? 'demo';

  const clientRef = useRef<LocalReportClient | null>(null);
  const registryRef = useRef<ReportRegistry | null>(null);
  const pipelineRef = useRef<UploadPipeline | null>(null);
  if (!clientRef.current) clientRef.current = new LocalReportClient();
  if (!registryRef.current) registryRef.current = new ReportRegistry();
  if (!pipelineRef.current) {
    pipelineRef.current = new UploadPipeline(
      clientRef.current,
      registryRef.current,
      2,
    );
  }

  const [loading, setLoading] = useState(true);

  // Bulk-load reports for the active case + reload when caseId changes.
  useEffect(() => {
    const client = clientRef.current!;
    const registry = registryRef.current!;
    let cancelled = false;
    setLoading(true);
    void client
      .list(caseId)
      .then((reports) => {
        if (cancelled) return;
        registry.setAll(reports);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(
          `Couldn't load reports: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        registry.clear();
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  // Tear down on unmount: revoke object URLs.
  useEffect(() => {
    return () => {
      clientRef.current?.dispose();
      registryRef.current?.dispose();
    };
  }, []);

  const value = useMemo<ReportsContextValue>(
    () => ({
      client: clientRef.current!,
      registry: registryRef.current!,
      pipeline: pipelineRef.current!,
      caseId,
      loading,
    }),
    [caseId, loading],
  );

  return (
    <ReportsContext.Provider value={value}>{children}</ReportsContext.Provider>
  );
}

/**
 * Convenience hook: drop a list of File objects into the upload pipeline.
 * Filters to supported types and toasts on rejected files.
 */
export function useReportDrop(): (files: ArrayLike<File>) => void {
  const { pipeline, caseId, registry } = useReportsContext();

  return useCallback(
    (files) => {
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
        const handle = pipeline.start({ file, caseId });
        handle.promise
          .then((report) => {
            if (report.status === 'failed') {
              toast.error(
                `${report.fileName}: ${report.errorMessage ?? 'Upload failed'}`,
              );
            } else if (report.status === 'ready') {
              toast.success(`${report.fileName} uploaded.`);
            }
          })
          .catch((err: Error) => {
            if (err.name !== 'AbortError') {
              toast.error(`${file.name}: ${err.message}`);
            }
          });
      }
      // `registry` consumed implicitly via the pipeline's `add` call.
      void registry;
    },
    [pipeline, caseId, registry],
  );
}
