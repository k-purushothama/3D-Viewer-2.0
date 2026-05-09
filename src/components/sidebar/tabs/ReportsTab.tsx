import { Upload } from 'lucide-react';
import styles from './ReportsTab.module.css';

export function ReportsTab() {
  return (
    <div className={styles.root}>
      <div className={styles.dropZone} role="button" tabIndex={0}>
        <Upload size={28} strokeWidth={1.5} className={styles.icon} />
        <p className={styles.title}>Drop reports here</p>
        <p className={styles.hint}>PPT, PDF, JPG, PNG</p>
      </div>
    </div>
  );
}
