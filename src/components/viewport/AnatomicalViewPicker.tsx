import styles from './AnatomicalViewPicker.module.css';

/**
 * Compact anatomical-compass widget for a 3D viewport. Six clickable
 * direction buttons arranged around a small skull silhouette. Each button
 * snaps the camera to that canonical view via the `onPick` callback — the
 * parent owns the camera + controls; this widget is presentational.
 */

export type AnatomicalView =
  | 'anterior'
  | 'posterior'
  | 'left'
  | 'right'
  | 'superior'
  | 'inferior';

interface Props {
  onPick: (view: AnatomicalView) => void;
  /** Shrinks every cell ~30% for tight layouts (e.g. quad view). */
  compact?: boolean;
}

export function AnatomicalViewPicker({ onPick, compact = false }: Props) {
  return (
    <div
      className={`${styles.widget} ${compact ? styles.widgetCompact : ''}`}
      aria-label="Anatomical view picker"
      role="toolbar"
    >
      <button
        type="button"
        className={`${styles.btn} ${styles.btnTop}`}
        onClick={() => onPick('anterior')}
        title="Anterior view (front)"
        aria-label="Anterior view"
      >
        A
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnCornerTL}`}
        onClick={() => onPick('superior')}
        title="Superior view (top-down)"
        aria-label="Superior view"
      >
        S
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnLeft}`}
        onClick={() => onPick('right')}
        title="Right-side view (looking from patient's right)"
        aria-label="Right-side view"
      >
        R
      </button>
      <div className={styles.figure} aria-hidden>
        <HumanSilhouette />
      </div>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnRight}`}
        onClick={() => onPick('left')}
        title="Left-side view (looking from patient's left)"
        aria-label="Left-side view"
      >
        L
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnCornerBR}`}
        onClick={() => onPick('inferior')}
        title="Inferior view (bottom-up)"
        aria-label="Inferior view"
      >
        I
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnBottom}`}
        onClick={() => onPick('posterior')}
        title="Posterior view (back)"
        aria-label="Posterior view"
      >
        P
      </button>
    </div>
  );
}

/** Iconic frontal skull outline — reads at any size from 32 px up.
 *  Stroke uses currentColor so hover states tint with the accent. */
function HumanSilhouette() {
  return (
    <svg viewBox="0 0 40 48" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M 20 3
           C 10 3, 4 10, 4 20
           C 4 24, 5 27, 7 29
           L 9 34
           C 9 38, 12 42, 15 43
           L 15 45
           L 25 45
           L 25 43
           C 28 42, 31 38, 31 34
           L 33 29
           C 35 27, 36 24, 36 20
           C 36 10, 30 3, 20 3 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
      <ellipse cx={13.5} cy={20} rx={3.2} ry={3.8} fill="currentColor" />
      <ellipse cx={26.5} cy={20} rx={3.2} ry={3.8} fill="currentColor" />
      <path
        d="M 20 26 L 17.5 31 Q 20 33 22.5 31 Z"
        fill="currentColor"
      />
      <path
        d="M 11 38 L 29 38"
        stroke="currentColor"
        strokeWidth={0.9}
        strokeLinecap="round"
      />
      <path
        d="M 14 38 L 14 40  M 17 38 L 17 40  M 20 38 L 20 40
           M 23 38 L 23 40  M 26 38 L 26 40"
        stroke="currentColor"
        strokeWidth={0.7}
        strokeLinecap="round"
      />
    </svg>
  );
}
