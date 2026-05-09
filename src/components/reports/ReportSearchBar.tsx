import { Search, X } from 'lucide-react';
import type { ReportKind } from '@/reports/types';
import styles from './ReportSearchBar.module.css';

interface ReportSearchBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  activeKinds: Set<ReportKind>;
  onToggleKind: (kind: ReportKind) => void;
  onClearKinds: () => void;
}

const KINDS: Array<{ id: ReportKind; label: string }> = [
  { id: 'ppt', label: 'PPT' },
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: 'Images' },
];

export function ReportSearchBar({
  query,
  onQueryChange,
  activeKinds,
  onToggleKind,
  onClearKinds,
}: ReportSearchBarProps) {
  return (
    <div className={styles.bar}>
      <div className={styles.searchWrap}>
        <Search size={13} strokeWidth={1.75} className={styles.searchIcon} />
        <input
          type="search"
          className={styles.searchInput}
          value={query}
          placeholder="Search filename"
          onChange={(e) => onQueryChange(e.currentTarget.value)}
        />
        {query.length > 0 && (
          <button
            type="button"
            className={styles.clearBtn}
            onClick={() => onQueryChange('')}
            aria-label="Clear search"
          >
            <X size={13} strokeWidth={1.75} />
          </button>
        )}
      </div>
      <div className={styles.chips}>
        <button
          type="button"
          className={styles.chip}
          data-active={activeKinds.size === 0 || undefined}
          onClick={onClearKinds}
        >
          All
        </button>
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            className={styles.chip}
            data-active={activeKinds.has(k.id) || undefined}
            onClick={() => onToggleKind(k.id)}
          >
            {k.label}
          </button>
        ))}
      </div>
    </div>
  );
}
