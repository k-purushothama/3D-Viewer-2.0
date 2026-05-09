import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useReportsContext } from '@/app/ReportsProvider';
import { useReports } from '@/reports/react/useReports';
import { useReportUploader } from '@/reports/react/useReportUpload';
import type { Report, ReportKind } from '@/reports/types';
import { toast } from '@/store';
import { ReportDropZone } from '@/components/reports/ReportDropZone';
import { ReportGallery } from '@/components/reports/ReportGallery';
import { ReportSearchBar } from '@/components/reports/ReportSearchBar';
import { ReportUploadProgress } from '@/components/reports/ReportUploadProgress';
import { ReportViewer } from '@/components/reports/viewer/ReportViewer';
import styles from './ReportsTab.module.css';

export function ReportsTab() {
  const { client, registry, pipeline, caseId, loading } = useReportsContext();
  const reports = useReports(registry);
  const upload = useReportUploader(pipeline, caseId);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeKinds, setActiveKinds] = useState<Set<ReportKind>>(new Set());
  const [openReport, setOpenReport] = useState<Report | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query.trim()), 200);
    return () => window.clearTimeout(id);
  }, [query]);

  const filtered = useMemo(() => {
    let list = reports;
    if (activeKinds.size > 0) {
      list = list.filter((r) => activeKinds.has(r.kind));
    }
    if (debouncedQuery) {
      const q = debouncedQuery.toLowerCase();
      list = list.filter((r) => r.fileName.toLowerCase().includes(q));
    }
    return list;
  }, [reports, activeKinds, debouncedQuery]);

  const onFiles = (files: FileList) => {
    upload(files);
  };

  const onDelete = async (report: Report) => {
    try {
      await client.delete(caseId, report.id);
      registry.remove(report.id);
      toast.success(`Deleted ${report.fileName}.`);
      if (openReport?.id === report.id) setOpenReport(null);
    } catch (err) {
      toast.error(
        `Couldn't delete: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const onRetry = async (report: Report) => {
    try {
      const updated = await client.retry(caseId, report.id);
      registry.update(updated.id, updated);
      toast.success(
        updated.status === 'failed'
          ? `${report.fileName} retry failed: ${updated.errorMessage ?? 'unknown error'}`
          : `${report.fileName} processed successfully.`,
      );
    } catch (err) {
      toast.error(
        `Retry failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const onOpen = async (report: Report) => {
    // Re-fetch to refresh URLs in case the gallery's cache is stale.
    const fresh = (await client.get(caseId, report.id)) ?? report;
    setOpenReport(fresh);
  };

  const isEmpty = !loading && reports.length === 0;
  const noMatches = !loading && reports.length > 0 && filtered.length === 0;

  return (
    <div className={styles.root}>
      {loading ? (
        <div className={styles.loading}>
          <Loader2 size={20} strokeWidth={2} className={styles.spin} />
          <span>Loading reports…</span>
        </div>
      ) : isEmpty ? (
        <div className={styles.empty}>
          <ReportDropZone onFiles={onFiles} variant="full" />
        </div>
      ) : (
        <>
          <ReportSearchBar
            query={query}
            onQueryChange={setQuery}
            activeKinds={activeKinds}
            onToggleKind={(k) =>
              setActiveKinds((prev) => {
                const next = new Set(prev);
                if (next.has(k)) next.delete(k);
                else next.add(k);
                return next;
              })
            }
            onClearKinds={() => setActiveKinds(new Set())}
          />

          <div className={styles.scroll}>
            {noMatches ? (
              <div className={styles.noMatches}>
                <p>No reports match your search.</p>
              </div>
            ) : (
              <ReportGallery
                reports={filtered}
                onOpen={onOpen}
                onDelete={onDelete}
                onRetry={onRetry}
              />
            )}

            <div className={styles.footerDrop}>
              <ReportDropZone onFiles={onFiles} variant="compact" />
            </div>
          </div>

          <ReportUploadProgress />
        </>
      )}

      <ReportViewer
        report={openReport}
        onOpenChange={(open) => {
          if (!open) setOpenReport(null);
        }}
      />
    </div>
  );
}
