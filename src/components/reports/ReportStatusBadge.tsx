import type { ReportStatus } from '@/reports/types';
import styles from './ReportStatusBadge.module.css';

interface ReportStatusBadgeProps {
  status: ReportStatus;
  /** When status === 'uploading', supply 0..1 for the inline bar. */
  progress?: number;
  compact?: boolean;
}

const LABELS: Record<ReportStatus, string> = {
  queued: 'Queued',
  uploading: 'Uploading',
  converting: 'Converting',
  ready: 'Ready',
  failed: 'Failed',
};

export function ReportStatusBadge({
  status,
  progress,
  compact = false,
}: ReportStatusBadgeProps) {
  return (
    <span
      className={styles.badge}
      data-status={status}
      data-compact={compact || undefined}
    >
      <span className={styles.dot} />
      <span className={styles.label}>
        {LABELS[status]}
        {status === 'uploading' && typeof progress === 'number'
          ? ` ${Math.round(progress * 100)}%`
          : ''}
      </span>
      {status === 'uploading' && typeof progress === 'number' && (
        <span className={styles.bar} aria-hidden="true">
          <span
            className={styles.barFill}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </span>
      )}
    </span>
  );
}
