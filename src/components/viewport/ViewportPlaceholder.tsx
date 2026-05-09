import { MousePointer2 } from 'lucide-react';
import styles from './ViewportPlaceholder.module.css';

/**
 * Empty-state overlay shown when the active stage has no objects loaded.
 * Drop-zone behaviour is wired at the Viewport level — this component is
 * purely visual.
 */
export function ViewportPlaceholder() {
  return (
    <div className={styles.placeholder} aria-live="polite">
      <div className={styles.card}>
        <h2 className={styles.title}>
          Load <span className={styles.accent}>STL</span>,{' '}
          <span className={styles.accent}>OBJ</span>, or{' '}
          <span className={styles.accent}>3MF</span> files to view 3D models
        </h2>

        <div className={styles.controls}>
          <div className={styles.row}>
            <span className={styles.key}>Left Mouse</span>
            <span className={styles.colon}>:</span>
            <span className={styles.value}>Rotate</span>
          </div>
          <div className={styles.row}>
            <span className={styles.key}>Right Mouse</span>
            <span className={styles.colon}>:</span>
            <span className={styles.value}>Pan</span>
          </div>
          <div className={styles.row}>
            <span className={styles.key}>Scroll</span>
            <span className={styles.colon}>:</span>
            <span className={styles.value}>Zoom</span>
          </div>
        </div>

        <div className={styles.hint}>
          <MousePointer2 size={14} strokeWidth={1.75} />
          <span>Drop files anywhere on the viewport, or use the toolbar.</span>
        </div>
      </div>
    </div>
  );
}
