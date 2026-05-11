import { Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useLoaderStore } from '@/store';
import styles from './LoaderOverlay.module.css';

/**
 * Full-screen modal-style loader. Subscribes to the global LoaderStore and
 * is shown whenever a long-running task (file import, plan load, etc.)
 * has marked itself active. Renders into document.body so it sits above all
 * panels and dialogs.
 */
export function LoaderOverlay() {
  const active = useLoaderStore((s) => s.active);
  const title = useLoaderStore((s) => s.title);
  const detail = useLoaderStore((s) => s.detail);
  const progress = useLoaderStore((s) => s.progress);

  if (!active || typeof document === 'undefined') return null;

  const pct =
    typeof progress === 'number' ? Math.round(progress * 100) : null;

  return createPortal(
    <div
      className={styles.backdrop}
      role="alertdialog"
      aria-modal="true"
      aria-busy="true"
      aria-label={title}
    >
      <div className={styles.panel}>
        <div className={styles.spinnerWrap} aria-hidden>
          <Loader2 className={styles.spinner} size={36} strokeWidth={2} />
        </div>
        <h2 className={styles.title}>{title}</h2>
        {detail && <p className={styles.detail}>{detail}</p>}

        <div className={styles.progressTrack} data-indeterminate={pct === null || undefined}>
          {pct === null ? (
            <span className={styles.indeterminate} />
          ) : (
            <span
              className={styles.progressFill}
              style={{ width: `${pct}%` }}
            />
          )}
        </div>

        {pct !== null && (
          <span className={styles.progressValue}>{pct}%</span>
        )}
      </div>
    </div>,
    document.body,
  );
}
