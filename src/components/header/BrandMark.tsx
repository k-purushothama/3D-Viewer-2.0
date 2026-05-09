import { ThreeDSurgicalLogo } from '@/assets/ThreeDSurgicalLogo';
import styles from './BrandMark.module.css';

export function BrandMark() {
  return (
    <div className={styles.brand}>
      <ThreeDSurgicalLogo size={24} className={styles.logo} />
      <span className={styles.wordmark}>3D Surgical</span>
      <span className={styles.versionPill}>v1.0.0</span>
    </div>
  );
}
