import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import styles from './InlineRename.module.css';

interface InlineRenameProps {
  value: string;
  onCommit: (next: string) => void;
  onCancel?: () => void;
  className?: string;
  selectOnMount?: boolean;
}

export function InlineRename({
  value,
  onCommit,
  onCancel,
  className,
  selectOnMount = true,
}: InlineRenameProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!inputRef.current) return;
    inputRef.current.focus();
    if (selectOnMount) inputRef.current.select();
  }, [selectOnMount]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) {
      onCommit(trimmed);
    } else {
      onCancel?.();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDraft(value);
      onCancel?.();
    }
  };

  return (
    <input
      ref={inputRef}
      className={`${styles.input} ${className ?? ''}`}
      value={draft}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      spellCheck={false}
    />
  );
}
