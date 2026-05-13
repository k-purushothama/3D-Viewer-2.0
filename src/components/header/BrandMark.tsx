import { useUIStore } from '@/store';
import styles from './BrandMark.module.css';

export function BrandMark() {
  const theme = useUIStore((s) => s.theme);
  // Two flavours of the wordmark logo: dark-theme has white text, light-
  // theme has black text. The mark + orange accents are the same in both.
  const logoSrc = theme === 'dark' ? '/logo-dark.svg' : '/logo-light.svg';
  return (
    <div className={styles.brand}>
      <img src={logoSrc} alt="3D Surgical" className={styles.logoImg} />
      <span className={styles.versionPill}>v2.0.0</span>
    </div>
  );
}
