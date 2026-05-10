import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Calendar,
  Check,
  Copy,
  Link2,
  Mail,
  Send,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import { toast } from '@/store';
import styles from './ShareCaseModal.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

type ExpiryDays = 1 | 7 | 14 | 30;

const EXPIRIES: Array<{ value: ExpiryDays; label: string }> = [
  { value: 1, label: '1 Day' },
  { value: 7, label: '7 Days' },
  { value: 14, label: '14 Days' },
  { value: 30, label: '30 Days' },
];

const SHARE_BASE = 'https://3dsurgical.app/share';

function buildShareLink(token: string, days: ExpiryDays, guest: boolean): string {
  const params = new URLSearchParams({ exp: String(days) });
  if (guest) params.set('guest', '1');
  return `${SHARE_BASE}/${token}?${params.toString()}`;
}

export function ShareCaseModal({ open, onClose }: Props) {
  const [email, setEmail] = useState('');
  const [expiry, setExpiry] = useState<ExpiryDays>(7);
  const [guestAccess, setGuestAccess] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const shareLink = useMemo(
    () => (token ? buildShareLink(token, expiry, guestAccess) : null),
    [token, expiry, guestAccess],
  );

  // Reset on open.
  useEffect(() => {
    if (!open) return;
    setEmail('');
    setExpiry(7);
    setGuestAccess(false);
    setToken(null);
    setCopied(false);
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

  const onGenerate = () => {
    setToken(nanoid(16));
    setCopied(false);
  };

  const onCopy = async () => {
    if (!shareLink) return;
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Couldn\'t copy — please copy manually.');
    }
  };

  const onSendInvite = () => {
    if (!shareLink) {
      toast.warning('Generate a link first.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      toast.warning('Enter a valid email address.');
      return;
    }
    // Placeholder — production wires to the backend invite endpoint.
    toast.success(`Invite queued for ${email}.`);
    onClose();
  };

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Share case"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <span className={styles.iconBadge} aria-hidden>
            <Share2 size={18} strokeWidth={2} />
          </span>
          <div className={styles.headerText}>
            <h2 className={styles.title}>Share Case</h2>
            <p className={styles.subtitle}>Share this 3D view with others</p>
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
          <section className={styles.field}>
            <label className={styles.fieldLabel}>
              <Mail size={13} strokeWidth={2} />
              <span>Email Address</span>
            </label>
            <input
              type="email"
              className={styles.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter recipient's email"
              autoComplete="email"
            />
          </section>

          <section className={styles.field}>
            <label className={styles.fieldLabel}>
              <Calendar size={13} strokeWidth={2} />
              <span>Link Expiry</span>
            </label>
            <div className={styles.pillRow}>
              {EXPIRIES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={styles.pill}
                  data-active={expiry === opt.value || undefined}
                  onClick={() => setExpiry(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          <section className={styles.toggleRow}>
            <span className={styles.toggleIcon} aria-hidden>
              <Users size={16} strokeWidth={2} />
            </span>
            <div className={styles.toggleText}>
              <span className={styles.toggleTitle}>Guest Access</span>
              <span className={styles.toggleHint}>
                Allow viewing without an account
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={guestAccess}
              className={styles.toggle}
              data-on={guestAccess || undefined}
              onClick={() => setGuestAccess((v) => !v)}
            >
              <span className={styles.toggleThumb} />
            </button>
          </section>

          <section className={styles.field}>
            <label className={styles.fieldLabel}>
              <Link2 size={13} strokeWidth={2} />
              <span>Shareable Link</span>
            </label>
            {!shareLink ? (
              <button
                type="button"
                className={styles.generateBtn}
                onClick={onGenerate}
              >
                <Link2 size={13} strokeWidth={2} />
                <span>Generate Link</span>
              </button>
            ) : (
              <div className={styles.linkResult}>
                <div className={styles.linkRow}>
                  <input
                    readOnly
                    value={shareLink}
                    className={styles.linkInput}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button
                    type="button"
                    className={styles.copyBtn}
                    data-copied={copied || undefined}
                    onClick={onCopy}
                    aria-label="Copy link"
                  >
                    {copied ? (
                      <>
                        <Check size={13} strokeWidth={2.5} />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} strokeWidth={2} />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <div className={styles.qrBlock}>
                  <div className={styles.qrFrame}>
                    <QRCodeSVG
                      value={shareLink}
                      size={140}
                      level="M"
                      includeMargin={false}
                      bgColor="#ffffff"
                      fgColor="#0f1115"
                    />
                  </div>
                  <div className={styles.qrText}>
                    <p className={styles.qrTitle}>Scan to view</p>
                    <p className={styles.qrHint}>
                      Recipients can scan with any phone camera to open the
                      shared case in their browser.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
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
            onClick={onSendInvite}
            disabled={!shareLink}
          >
            <Send size={13} strokeWidth={2} />
            <span>Send Invite</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
