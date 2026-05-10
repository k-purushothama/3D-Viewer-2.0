import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';
import styles from './VRComingSoonModal.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function VRComingSoonModal({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="VR coming soon"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label="Close"
        >
          <X size={16} />
        </button>

        <div className={styles.iconWrap} aria-hidden>
          <VRGoggles />
        </div>

        <h2 className={styles.title}>
          VR is coming soon <span className={styles.emoji}>🥽</span>
        </h2>
        <p className={styles.body}>
          The 3D Viewer is fully <strong>VR-compatible</strong>. We're polishing
          the immersive headset experience and rolling it out shortly. Stay
          tuned for an even more hands-on way to plan surgeries.
          <span className={styles.emoji}> ✨</span>
        </p>

        <div className={styles.tagline}>
          <Sparkles size={13} strokeWidth={2} />
          <span>Coming to a headset near you</span>
        </div>

        <button type="button" className={styles.primary} onClick={onClose}>
          Got it
        </button>
      </div>
    </div>,
    document.body,
  );
}

function VRGoggles() {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      strokeWidth="1.6"
      stroke="currentColor"
    >
      <rect x="2" y="7" width="20" height="11" rx="3" />
      <path d="M8.5 11.5l-1.5 2.5 1.5 2.5" strokeLinecap="round" />
      <path d="M15.5 11.5l1.5 2.5 -1.5 2.5" strokeLinecap="round" />
      <circle cx="8" cy="13" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="16" cy="13" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}
