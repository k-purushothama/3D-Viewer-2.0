import { Skull } from 'lucide-react';
import styles from './OrientationGizmo.module.css';

/**
 * Anatomical orientation gizmo:
 *   .  S  A
 *   R [☠] L
 *   .  P  I
 *
 * S = Superior, A = Anterior, R = Right, L = Left, P = Posterior, I = Inferior.
 */
export function OrientationGizmo() {
  return (
    <div
      className={styles.gizmo}
      role="img"
      aria-label="Orientation: Superior, Anterior, Right, Left, Posterior, Inferior"
    >
      <span className={styles.empty} aria-hidden="true" />
      <button type="button" className={styles.cell} aria-label="Superior">S</button>
      <button type="button" className={styles.cell} aria-label="Anterior">A</button>

      <button type="button" className={styles.cell} aria-label="Right">R</button>
      <span className={styles.center} aria-hidden="true">
        <Skull size={14} strokeWidth={1.75} />
      </span>
      <button type="button" className={styles.cell} aria-label="Left">L</button>

      <span className={styles.empty} aria-hidden="true" />
      <button type="button" className={styles.cell} aria-label="Posterior">P</button>
      <button type="button" className={styles.cell} aria-label="Inferior">I</button>
    </div>
  );
}
