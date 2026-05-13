import { useEffect, useRef, useState, type ReactNode } from "react";
import { Lock, Eye, EyeOff } from "lucide-react";
import { useUIStore } from "@/store";
import styles from "./PasswordGate.module.css";

/**
 * SHA-256 hex digest of the access password. Stored as a hash rather than
 * plaintext so a casual look at the bundle doesn't reveal it — note this
 * is NOT real authentication, only a soft "please go away" gate suitable
 * for staging deployments. Anything sensitive must live behind a real
 * server-side check.
 */
const PASSWORD_HASH =
  "27da3c0fc53a3de897932da0b28843b688369e1a2231393543bc529ba638af0c";

interface Props {
  children: ReactNode;
}

/**
 * Full-screen password prompt rendered before the rest of the app. Unlock
 * state lives only in React memory — every page reload re-prompts. This
 * matches the user's request that the gate also catches refreshes, not
 * just fresh tabs.
 */
export function PasswordGate({ children }: Props) {
  const [unlocked, setUnlocked] = useState<boolean>(false);
  if (unlocked) return <>{children}</>;
  return <LockScreen onUnlock={() => setUnlocked(true)} />;
}

interface LockScreenProps {
  onUnlock: () => void;
}

function LockScreen({ onUnlock }: LockScreenProps) {
  const theme = useUIStore((s) => s.theme);
  const logoSrc = theme === "dark" ? "/logo-dark.svg" : "/logo-light.svg";

  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Wrong-password attempts in this tab. Lightly slows brute force by
   *  pausing increasingly between attempts. */
  const attempts = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const onSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Throttle: 250ms × attempt^2, capped at 2.5s. Cheap defence against
      // someone scripting the form — they'd still succeed if they know the
      // password, just not in a tight loop.
      const wait = Math.min(2500, 250 * Math.pow(attempts.current, 2));
      if (wait > 0) await new Promise<void>((r) => setTimeout(r, wait));

      const ok = await verifyPassword(value);
      if (!ok) {
        attempts.current += 1;
        setError("Wrong password.");
        setValue("");
        inputRef.current?.focus();
        return;
      }
      onUnlock();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.root}>
      <form className={styles.card} onSubmit={onSubmit}>
        <img src={logoSrc} alt="3D Surgical" className={styles.logo} />
        <h1 className={styles.title}>Restricted access</h1>
        <p className={styles.subtitle}>
          Enter the access password to continue.
        </p>

        <label className={styles.field}>
          <Lock size={14} strokeWidth={1.75} className={styles.fieldIcon} />
          <input
            ref={inputRef}
            type={show ? "text" : "password"}
            value={value}
            onChange={(e) => {
              setValue(e.currentTarget.value);
              if (error) setError(null);
            }}
            className={styles.input}
            placeholder="Password"
            autoComplete="current-password"
            spellCheck={false}
            autoCapitalize="none"
            disabled={busy}
            aria-invalid={!!error}
          />
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Hide password" : "Show password"}
            tabIndex={-1}
          >
            {show ? (
              <EyeOff size={14} strokeWidth={1.75} />
            ) : (
              <Eye size={14} strokeWidth={1.75} />
            )}
          </button>
        </label>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className={styles.submit}
          disabled={busy || value.length === 0}
        >
          {busy ? "Checking…" : "Unlock"}
        </button>

        <p className={styles.note}>
          Please don't redistribute the password with unauthorized users.
        </p>
      </form>
    </div>
  );
}

/**
 * Hash the supplied password with SHA-256 (browser Web Crypto) and
 * constant-time-compare against the embedded digest.
 */
async function verifyPassword(input: string): Promise<boolean> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return constantTimeEquals(hex, PASSWORD_HASH);
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
