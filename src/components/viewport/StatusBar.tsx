import styles from './StatusBar.module.css';

export function StatusBar() {
  return (
    <div className={styles.bar} role="status">
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.text}>
        Pending 510K and CE approval. Current use at clinical discretion.
      </span>
    </div>
  );
}
