import { useEffect, useRef, useState } from 'react';
import { Document, Page } from 'react-pdf';
import { Loader2 } from 'lucide-react';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import styles from './PdfReportViewer.module.css';

interface PdfReportViewerProps {
  url: string;
  page: number;
  scale: number;
  /** Called once the PDF is loaded so the parent can update its page count. */
  onLoaded: (numPages: number) => void;
  /** Called on render failure. */
  onError?: (err: Error) => void;
}

/**
 * Single-page PDF renderer. Rendering all pages at once kills perf on
 * 50+-slide decks; the parent owns the page index and we render one at a time.
 * Width fits the container; scale is multiplicative on top of fit-width.
 */
export function PdfReportViewer({
  url,
  page,
  scale,
  onLoaded,
  onError,
}: PdfReportViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [pageRendering, setPageRendering] = useState(true);

  // Track container width via ResizeObserver for fit-width behavior.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      setContainerWidth(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={containerRef} className={styles.container}>
      <Document
        file={url}
        onLoadSuccess={(pdf) => onLoaded(pdf.numPages)}
        onLoadError={(err) => onError?.(err)}
        loading={
          <div className={styles.spinner}>
            <Loader2 size={20} strokeWidth={2} className={styles.spin} />
            <span>Loading PDF…</span>
          </div>
        }
        error={
          <div className={styles.errorState}>Could not load this PDF.</div>
        }
        className={styles.doc}
      >
        {containerWidth > 0 && (
          <div className={styles.pageWrap}>
            {pageRendering && (
              <div className={styles.pageSpinner}>
                <Loader2
                  size={20}
                  strokeWidth={2}
                  className={styles.spin}
                />
              </div>
            )}
            <Page
              pageNumber={page}
              width={Math.max(containerWidth - 32, 100)}
              scale={scale}
              renderTextLayer
              renderAnnotationLayer={false}
              onRenderSuccess={() => setPageRendering(false)}
              onRenderError={() => setPageRendering(false)}
              loading=""
              error={
                <div className={styles.errorState}>
                  Could not render page {page}.
                </div>
              }
              className={styles.page}
            />
          </div>
        )}
      </Document>
    </div>
  );
}
