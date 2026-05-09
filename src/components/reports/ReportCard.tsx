import { useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Download,
  Eye,
  FileImage,
  FileText,
  MoreHorizontal,
  Presentation,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { Report } from '@/reports/types';
import { formatBytes, formatRelativeTime } from '@/reports/fileValidation';
import { ReportStatusBadge } from './ReportStatusBadge';
import styles from './ReportCard.module.css';

interface ReportCardProps {
  report: Report;
  onOpen: (report: Report) => void;
  onDelete: (report: Report) => void;
  onRetry: (report: Report) => void;
}

const KIND_LABELS = { ppt: 'PPT', pdf: 'PDF', image: 'IMG' } as const;

export function ReportCard({
  report,
  onOpen,
  onDelete,
  onRetry,
}: ReportCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const KindIcon =
    report.kind === 'pdf'
      ? FileText
      : report.kind === 'image'
        ? FileImage
        : Presentation;

  const previewable = report.status === 'ready' && !!report.viewerUrl;

  return (
    <div
      className={styles.card}
      data-status={report.status}
      data-clickable={previewable || undefined}
      onClick={() => {
        if (previewable) onOpen(report);
      }}
      role={previewable ? 'button' : undefined}
      tabIndex={previewable ? 0 : undefined}
      onKeyDown={(e) => {
        if (!previewable) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(report);
        }
      }}
    >
      <div className={styles.thumbWrap}>
        {report.thumbnailUrl ? (
          <img
            className={styles.thumb}
            src={report.thumbnailUrl}
            alt={`${report.fileName} preview`}
            loading="lazy"
            draggable={false}
          />
        ) : (
          <div className={styles.thumbPlaceholder}>
            <KindIcon size={28} strokeWidth={1.5} />
          </div>
        )}
        <span className={styles.kindBadge}>
          <KindIcon size={11} strokeWidth={2} />
          {KIND_LABELS[report.kind]}
        </span>
        {report.kind === 'pdf' && report.pageCount ? (
          <span className={styles.pageCount}>{report.pageCount} pages</span>
        ) : null}
        {previewable && (
          <span className={styles.openOverlay} aria-hidden="true">
            <Eye size={20} strokeWidth={1.75} />
          </span>
        )}
      </div>

      <div className={styles.body}>
        <div className={styles.titleRow}>
          <span className={styles.title} title={report.fileName}>
            {report.fileName}
          </span>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className={styles.kebab}
                aria-label="Report actions"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal size={14} strokeWidth={1.75} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className={styles.menu}
                onClick={(e) => e.stopPropagation()}
              >
                {previewable && (
                  <DropdownMenu.Item
                    className={styles.menuItem}
                    onSelect={() => onOpen(report)}
                  >
                    <Eye size={13} strokeWidth={1.75} />
                    <span>Open</span>
                  </DropdownMenu.Item>
                )}
                {report.downloadUrl && (
                  <DropdownMenu.Item
                    className={styles.menuItem}
                    onSelect={() => downloadFile(report)}
                  >
                    <Download size={13} strokeWidth={1.75} />
                    <span>Download original</span>
                  </DropdownMenu.Item>
                )}
                {report.status === 'failed' && (
                  <DropdownMenu.Item
                    className={styles.menuItem}
                    onSelect={() => onRetry(report)}
                  >
                    <RefreshCw size={13} strokeWidth={1.75} />
                    <span>Retry</span>
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Separator className={styles.menuSep} />
                <DropdownMenu.Item
                  className={`${styles.menuItem} ${styles.menuDanger}`}
                  onSelect={(e) => {
                    e.preventDefault();
                    setConfirmingDelete(true);
                  }}
                >
                  <Trash2 size={13} strokeWidth={1.75} />
                  <span>Delete…</span>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
        <div className={styles.meta}>
          <span>{formatBytes(report.sizeBytes)}</span>
          <span className={styles.metaSep}>·</span>
          <span>{formatRelativeTime(report.createdAt)}</span>
        </div>
        {report.status !== 'ready' && (
          <ReportStatusBadge status={report.status} compact />
        )}
        {report.status === 'failed' && report.errorMessage && (
          <div className={styles.errorMsg} title={report.errorMessage}>
            {report.errorMessage}
          </div>
        )}
      </div>

      {confirmingDelete && (
        <div
          className={styles.confirmOverlay}
          onClick={(e) => e.stopPropagation()}
        >
          <p className={styles.confirmText}>
            Delete <strong>{report.fileName}</strong>?
          </p>
          <div className={styles.confirmActions}>
            <button
              type="button"
              className={styles.confirmCancel}
              onClick={() => setConfirmingDelete(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.confirmDelete}
              onClick={() => {
                setConfirmingDelete(false);
                onDelete(report);
              }}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function downloadFile(report: Report): void {
  if (!report.downloadUrl) return;
  const link = document.createElement('a');
  link.href = report.downloadUrl;
  link.download = report.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
