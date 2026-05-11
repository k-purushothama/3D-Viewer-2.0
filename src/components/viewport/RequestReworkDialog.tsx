import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { toast } from '@/store';
import styles from './RequestReworkDialog.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function RequestReworkDialog({ open, onClose }: Props) {
  const [details, setDetails] = useState('');

  useEffect(() => {
    if (open) setDetails('');
  }, [open]);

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

  if (!open || typeof document === 'undefined') return null;

  const onConfirm = () => {
    if (!details.trim()) {
      toast.warning('Please describe the changes needed.');
      return;
    }
    toast.success('Rework requested — the design team will be notified.');
    onClose();
  };

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Request rework"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <span className={styles.iconBadge} aria-hidden>
            <AlertTriangle size={20} strokeWidth={2.2} />
          </span>
          <div className={styles.headerText}>
            <h2 className={styles.title}>Request Rework</h2>
            <p className={styles.subtitle}>Specify changes needed</p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.notice} role="alert">
            <AlertTriangle size={16} strokeWidth={2} className={styles.noticeIcon} />
            <p className={styles.noticeText}>
              This will send the case back for revision. The design team will
              be notified with your feedback.
            </p>
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="rework-details">
              Additional Details
            </label>
            <textarea
              id="rework-details"
              className={styles.textarea}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe specific changes needed…"
              rows={5}
              autoFocus
            />
          </div>
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.btnDanger}
            onClick={onConfirm}
          >
            <AlertTriangle size={14} strokeWidth={2.5} />
            <span>Confirm Rework</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
