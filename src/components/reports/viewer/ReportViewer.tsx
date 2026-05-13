import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileImage,
  FileText,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Presentation,
  X,
} from 'lucide-react';
import type { Report } from '@/reports/types';
import { PdfReportViewer } from './PdfReportViewer';
import { ImageReportViewer } from './ImageReportViewer';
import { PptReportViewer } from './PptReportViewer';
import styles from './ReportViewer.module.css';

interface ReportViewerProps {
  report: Report | null;
  onOpenChange: (open: boolean) => void;
}

const KIND_LABELS = { ppt: 'PPT', pdf: 'PDF', image: 'Image' } as const;
const ZOOM_STEP = 0.15;
const MIN_SCALE = 0.5;
const MAX_SCALE = 4;

export function ReportViewer({ report, onOpenChange }: ReportViewerProps) {
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState<number | null>(
    report?.pageCount ?? null,
  );
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Reset transient viewer state when the report changes.
  useEffect(() => {
    setPage(1);
    setScale(1);
    setPageCount(report?.pageCount ?? null);
  }, [report?.id, report?.pageCount]);

  // Keyboard shortcuts.
  useEffect(() => {
    if (!report) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (report.kind === 'pdf' && pageCount) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setPage((p) => Math.min(p + 1, pageCount));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setPage((p) => Math.max(p - 1, 1));
        }
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setScale((s) => Math.min(MAX_SCALE, +(s + ZOOM_STEP).toFixed(2)));
      } else if (e.key === '-') {
        e.preventDefault();
        setScale((s) => Math.max(MIN_SCALE, +(s - ZOOM_STEP).toFixed(2)));
      } else if (e.key === '0') {
        e.preventDefault();
        setScale(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [report, pageCount]);

  // Track fullscreen state for the icon.
  useEffect(() => {
    const sync = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const KindIcon = !report
    ? FileText
    : report.kind === 'pdf'
      ? FileText
      : report.kind === 'image'
        ? FileImage
        : Presentation;

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => undefined);
    } else {
      containerRef.current.requestFullscreen?.().catch(() => undefined);
    }
  };

  const download = () => {
    if (!report?.downloadUrl) return;
    const a = document.createElement('a');
    a.href = report.downloadUrl;
    a.download = report.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <Dialog.Root open={!!report} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.content}
          aria-describedby={undefined}
          ref={containerRef}
        >
          {report ? (
            <>
              <Dialog.Title className={styles.srOnly}>
                {report.fileName}
              </Dialog.Title>
              <header className={styles.header}>
                <span className={styles.kindBadge}>
                  <KindIcon size={12} strokeWidth={1.75} />
                  {KIND_LABELS[report.kind]}
                </span>
                <span className={styles.title} title={report.fileName}>
                  {report.fileName}
                </span>

                {report.kind === 'pdf' && pageCount && (
                  <div className={styles.pageNav}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => setPage((p) => Math.max(p - 1, 1))}
                      disabled={page <= 1}
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={14} strokeWidth={1.75} />
                    </button>
                    <span className={styles.pageInd}>
                      <input
                        type="number"
                        className={styles.pageInput}
                        min={1}
                        max={pageCount}
                        value={page}
                        onChange={(e) => {
                          const v = Number.parseInt(
                            e.currentTarget.value,
                            10,
                          );
                          if (!Number.isNaN(v)) {
                            setPage(Math.max(1, Math.min(pageCount, v)));
                          }
                        }}
                      />
                      <span>/ {pageCount}</span>
                    </span>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() =>
                        setPage((p) => Math.min(p + 1, pageCount))
                      }
                      disabled={page >= pageCount}
                      aria-label="Next page"
                    >
                      <ChevronRight size={14} strokeWidth={1.75} />
                    </button>
                  </div>
                )}

                {report.kind === 'pdf' && (
                  <div className={styles.zoomGroup}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() =>
                        setScale((s) =>
                          Math.max(MIN_SCALE, +(s - ZOOM_STEP).toFixed(2)),
                        )
                      }
                      aria-label="Zoom out"
                    >
                      <Minus size={14} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className={styles.zoomReadout}
                      onClick={() => setScale(1)}
                      title="Reset to 100%"
                    >
                      {Math.round(scale * 100)}%
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() =>
                        setScale((s) =>
                          Math.min(MAX_SCALE, +(s + ZOOM_STEP).toFixed(2)),
                        )
                      }
                      aria-label="Zoom in"
                    >
                      <Plus size={14} strokeWidth={1.75} />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={download}
                  aria-label="Download"
                  disabled={!report.downloadUrl}
                  title="Download original"
                >
                  <Download size={14} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={toggleFullscreen}
                  aria-label={
                    isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'
                  }
                  title={
                    isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'
                  }
                >
                  {isFullscreen ? (
                    <Minimize2 size={14} strokeWidth={1.75} />
                  ) : (
                    <Maximize2 size={14} strokeWidth={1.75} />
                  )}
                </button>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Close"
                  >
                    <X size={14} strokeWidth={1.75} />
                  </button>
                </Dialog.Close>
              </header>

              <div className={styles.body}>
                {report.kind === 'image' && report.viewerUrl && (
                  <ImageReportViewer
                    url={report.viewerUrl}
                    alt={report.fileName}
                  />
                )}
                {report.kind === 'pdf' && report.viewerUrl && (
                  <PdfReportViewer
                    url={report.viewerUrl}
                    page={page}
                    scale={scale}
                    onLoaded={(n) => setPageCount(n)}
                  />
                )}
                {report.kind === 'ppt' &&
                  (report.downloadUrl ? (
                    <PptReportViewer
                      url={report.downloadUrl}
                      isPptx={isPptxFile(report)}
                      onDownload={download}
                    />
                  ) : (
                    <div className={styles.unsupported}>
                      <Presentation size={48} strokeWidth={1.5} />
                      <p className={styles.unsupportedTitle}>
                        PowerPoint preview not available
                      </p>
                      <p className={styles.unsupportedHint}>
                        The file blob has expired. Re-upload to preview again.
                      </p>
                    </div>
                  ))}
                {report.kind !== 'ppt' && !report.viewerUrl && (
                  <div className={styles.unsupported}>
                    <p className={styles.unsupportedTitle}>
                      Preview unavailable
                    </p>
                    <p className={styles.unsupportedHint}>
                      The viewer URL has expired or the file is missing.
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** True for files that look like Office Open XML PPTX (zip-based). Used to
 *  decide whether the in-browser PPTX reader has any chance of opening it
 *  — legacy `.ppt` (binary OLE format) routes to the download fallback. */
function isPptxFile(report: Report): boolean {
  const name = report.fileName.toLowerCase();
  if (name.endsWith('.pptx')) return true;
  if (name.endsWith('.ppt')) return false;
  // Fall back to mime type if the extension is missing.
  return report.mimeType.includes('openxmlformats');
}
