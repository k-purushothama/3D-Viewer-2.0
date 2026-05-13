import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2 } from 'lucide-react';
import { readPptxPreview, type PptxPreview } from '@/reports/pptxReader';
import styles from './PptReportViewer.module.css';

interface Props {
  /** Object URL pointing at the original PPT(X) blob. */
  url: string;
  /** True for `.pptx` files; false for legacy `.ppt` (binary, unreadable). */
  isPptx: boolean;
  /** Triggered by the "Download to open in PowerPoint" button. */
  onDownload?: () => void;
}

/**
 * Best-effort in-browser preview for PowerPoint files. `.pptx` is a ZIP
 * package, so we extract the slide-1 thumbnail PowerPoint stamps in plus
 * every embedded image (radiographs, diagrams, etc.) and present them as a
 * navigable slideshow. Legacy `.ppt` (binary OLE format) can't be parsed
 * in the browser without a heavy native lib, so we fall through to the
 * download-only message there.
 */
export function PptReportViewer({ url, isPptx, onDownload }: Props) {
  const [preview, setPreview] = useState<PptxPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const previewRef = useRef<PptxPreview | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setIndex(0);

    if (!isPptx) {
      // .ppt legacy — bail straight to fallback message.
      setLoading(false);
      setError(
        'Legacy .ppt files can\'t be previewed in the browser. Download to open in PowerPoint.',
      );
      return;
    }

    (async () => {
      try {
        const res = await fetch(url);
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const pkg = await readPptxPreview(buf);
        if (cancelled) {
          pkg.dispose();
          return;
        }
        previewRef.current = pkg;
        setPreview(pkg);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setError(
          `Couldn't read the presentation: ${err instanceof Error ? err.message : String(err)}`,
        );
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      previewRef.current?.dispose();
      previewRef.current = null;
    };
  }, [url, isPptx]);

  // Combine cover + media into a single ordered slide list. The cover comes
  // first so the user sees the deck's title slide right away.
  const slides = preview
    ? [
        ...(preview.cover ? [preview.cover] : []),
        ...preview.media,
      ]
    : [];
  const total = slides.length;

  // Keyboard navigation while the viewer is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (total === 0) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIndex((i) => Math.min(i + 1, total - 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  if (loading) {
    return (
      <div className={styles.center}>
        <Loader2 size={28} strokeWidth={1.75} className={styles.spin} />
        <p className={styles.dim}>Reading presentation…</p>
      </div>
    );
  }

  if (error || total === 0) {
    return (
      <div className={styles.center}>
        <p className={styles.title}>
          {isPptx ? 'No previewable content found' : 'Preview not available'}
        </p>
        <p className={styles.dim}>
          {error ??
            'This presentation has no embedded slide thumbnail or media images.'}
        </p>
        {onDownload && (
          <button
            type="button"
            className={styles.downloadBtn}
            onClick={onDownload}
          >
            <Download size={14} strokeWidth={1.75} />
            Download to open in PowerPoint
          </button>
        )}
      </div>
    );
  }

  const cur = slides[Math.min(index, total - 1)]!;
  return (
    <div className={styles.root}>
      <div className={styles.canvas}>
        <img
          src={cur.url}
          alt={`Slide ${index + 1} of ${total}`}
          className={styles.image}
        />
      </div>
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.navBtn}
          onClick={() => setIndex((i) => Math.max(i - 1, 0))}
          disabled={index <= 0}
          aria-label="Previous slide"
        >
          <ChevronLeft size={14} strokeWidth={1.75} />
        </button>
        <span className={styles.counter}>
          {index + 1} / {total}
        </span>
        <button
          type="button"
          className={styles.navBtn}
          onClick={() => setIndex((i) => Math.min(i + 1, total - 1))}
          disabled={index >= total - 1}
          aria-label="Next slide"
        >
          <ChevronRight size={14} strokeWidth={1.75} />
        </button>
        <span className={styles.note}>
          Approximate preview · download for full fidelity
        </span>
      </div>
    </div>
  );
}
