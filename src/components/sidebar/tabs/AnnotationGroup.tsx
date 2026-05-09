import { useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown, ChevronRight, Eye, EyeOff } from 'lucide-react';
import type { Annotation, AnnotationRegistry, SceneManager } from '@/viewer';
import { AnnotationRow } from './AnnotationRow';
import styles from './AnnotationGroup.module.css';

interface AnnotationGroupProps {
  title: string;
  Icon: LucideIcon;
  items: Annotation[];
  selectedId: string | null;
  registry: AnnotationRegistry;
  manager: SceneManager;
  renderValue: (a: Annotation) => string;
}

export function AnnotationGroup({
  title,
  Icon,
  items,
  selectedId,
  registry,
  manager,
  renderValue,
}: AnnotationGroupProps) {
  const [open, setOpen] = useState(true);

  // Group is "visible" if any item is visible. Toggle hides/shows all.
  const allVisible = useMemo(
    () => items.length > 0 && items.every((a) => a.visible),
    [items],
  );
  const someVisible = useMemo(
    () => items.some((a) => a.visible),
    [items],
  );

  const toggleAll = () => {
    if (items.length === 0) return;
    const next = !someVisible; // if any visible → hide all; else show all
    for (const a of items) a.setVisible(next);
  };

  return (
    <section className={styles.group}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.chev}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Collapse group' : 'Expand group'}
        >
          {open ? (
            <ChevronDown size={14} strokeWidth={2} />
          ) : (
            <ChevronRight size={14} strokeWidth={2} />
          )}
        </button>
        <Icon size={14} strokeWidth={1.75} className={styles.kindIcon} />
        <span className={styles.title}>{title}</span>
        <span className={styles.count}>{items.length}</span>
        {items.length > 0 && (
          <button
            type="button"
            className={styles.iconBtn}
            onClick={toggleAll}
            aria-label={
              someVisible
                ? `Hide all ${title.toLowerCase()} measurements`
                : `Show all ${title.toLowerCase()} measurements`
            }
            aria-pressed={!someVisible}
            data-active={!someVisible || undefined}
            title={
              someVisible
                ? 'Hide all in group'
                : 'Show all in group'
            }
          >
            {allVisible || someVisible ? (
              <Eye size={13} strokeWidth={1.75} />
            ) : (
              <EyeOff size={13} strokeWidth={1.75} />
            )}
          </button>
        )}
      </header>

      {open && items.length > 0 && (
        <div className={styles.body}>
          {items.map((a) => (
            <AnnotationRow
              key={a.id}
              annotation={a}
              selected={selectedId === a.id}
              registry={registry}
              manager={manager}
              renderValue={renderValue}
            />
          ))}
        </div>
      )}
    </section>
  );
}
