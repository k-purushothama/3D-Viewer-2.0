import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, X } from 'lucide-react';
import { toast } from '@/store';
import styles from './ApproveCaseDialog.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ApproveCaseDialog({ open, onClose }: Props) {
  const [reviewed, setReviewed] = useState(false);
  const [comment, setComment] = useState('');

  // Reset when the dialog re-opens so prior state doesn't leak.
  useEffect(() => {
    if (open) {
      setReviewed(false);
      setComment('');
    }
  }, [open]);

  // Esc closes.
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
    if (!reviewed) return;
    toast.success(
      comment.trim().length > 0
        ? 'Case approved with comment.'
        : 'Case approved.',
    );
    onClose();
  };

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Approve case"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <span className={styles.iconBadge} aria-hidden>
            <CheckCircle2 size={20} strokeWidth={2.2} />
          </span>
          <div className={styles.headerText}>
            <h2 className={styles.title}>Approve Case</h2>
            <p className={styles.subtitle}>Review and confirm approval</p>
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
          <button
            type="button"
            role="checkbox"
            aria-checked={reviewed}
            className={styles.consent}
            data-checked={reviewed || undefined}
            onClick={() => setReviewed((v) => !v)}
          >
            <span className={styles.checkbox} aria-hidden>
              {reviewed && <Check size={12} strokeWidth={3} />}
            </span>
            <span className={styles.consentText}>
              <span className={styles.consentTitle}>
                I have reviewed the case report
              </span>
              <span className={styles.consentHint}>
                Confirm that you've verified all measurements, implant specs,
                and surgical planning details.
              </span>
            </span>
          </button>

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="approve-comment">
              Approval Comment <span className={styles.optional}>(optional)</span>
            </label>
            <textarea
              id="approve-comment"
              className={styles.textarea}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Add any notes or comments…"
              rows={4}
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
            className={styles.btnPrimary}
            onClick={onConfirm}
            disabled={!reviewed}
          >
            <Check size={14} strokeWidth={2.5} />
            <span>Confirm Approval</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
