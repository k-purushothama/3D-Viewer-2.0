import styles from './HotkeyHint.module.css';

export function HotkeyHint() {
  return (
    <div className={styles.hint} aria-hidden="true">
      <kbd className={styles.kbd}>DblClick</kbd>
      <span>Landmark</span>
      <span className={styles.divider}>|</span>
      <kbd className={styles.kbd}>Shift</kbd>
      <span className={styles.plus}>+</span>
      <kbd className={styles.kbd}>DblClick</kbd>
      <span>Crosshair</span>
    </div>
  );
}
