import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useToastStore, type ToastKind } from '@/store';
import styles from './Toast.module.css';

const ICONS: Record<ToastKind, LucideIcon> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

/**
 * Top-right stack of transient notifications. Each toast auto-dismisses at
 * its `expiresAt` timestamp; sticky toasts (expiresAt === 0) only leave on
 * manual dismiss.
 */
export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  // Tick every 250ms to expire timed toasts.
  const [, force] = useState(0);
  useEffect(() => {
    if (toasts.length === 0) return;
    const id = window.setInterval(() => force((x) => x + 1), 250);
    return () => window.clearInterval(id);
  }, [toasts.length]);

  // Drop expired toasts on each tick.
  useEffect(() => {
    const now = Date.now();
    for (const t of toasts) {
      if (t.expiresAt > 0 && t.expiresAt <= now) dismiss(t.id);
    }
  });

  if (toasts.length === 0) return null;

  return (
    <div className={styles.stack} role="region" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.kind];
        return (
          <div
            key={t.id}
            className={styles.toast}
            data-kind={t.kind}
            role={t.kind === 'error' ? 'alert' : 'status'}
          >
            <Icon
              size={16}
              strokeWidth={1.75}
              className={styles.icon}
              aria-hidden="true"
            />
            <span className={styles.message}>{t.message}</span>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
            >
              <X size={12} strokeWidth={2} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
