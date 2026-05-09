import { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import {
  useAutoClearUploads,
  useReportUploads,
} from '@/reports/react/useReportUpload';
import { ReportStatusBadge } from './ReportStatusBadge';
import styles from './ReportUploadProgress.module.css';

/**
 * Bottom-of-tab progress strip. Auto-hides 3s after all uploads complete.
 * Per-row cancel button aborts the underlying request.
 */
export function ReportUploadProgress() {
  useAutoClearUploads();
  const { entries, remove } = useReportUploads();
  const [collapsed, setCollapsed] = useState(false);

  if (entries.length === 0) return null;

  const inFlight = entries.filter(
    (e) => e.status !== 'ready' && e.status !== 'failed',
  ).length;

  return (
    <div className={styles.strip} data-collapsed={collapsed || undefined}>
      <header className={styles.header}>
        <span className={styles.title}>
          {inFlight > 0
            ? `Uploading ${inFlight} report${inFlight === 1 ? '' : 's'}`
            : `Uploads complete`}
        </span>
        <button
          type="button"
          className={styles.toggle}
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? 'Expand' : 'Collapse'}
        >
          {collapsed ? (
            <ChevronUp size={13} strokeWidth={1.75} />
          ) : (
            <ChevronDown size={13} strokeWidth={1.75} />
          )}
        </button>
      </header>

      {!collapsed && (
        <ul className={styles.list}>
          {entries.map((e) => (
            <li key={e.localId} className={styles.item}>
              <span className={styles.fileName} title={e.fileName}>
                {e.fileName}
              </span>
              <ReportStatusBadge
                status={e.status}
                progress={e.progress}
                compact
              />
              {e.status === 'uploading' || e.status === 'converting' ? (
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={() => {
                    e.cancel?.();
                    remove(e.localId);
                  }}
                  aria-label="Cancel upload"
                >
                  <X size={13} strokeWidth={1.75} />
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={() => remove(e.localId)}
                  aria-label="Dismiss"
                >
                  <X size={13} strokeWidth={1.75} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
