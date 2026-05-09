import { useState } from 'react';
import { Eye, EyeOff, Trash2 } from 'lucide-react';
import type {
  Annotation,
  AnnotationRegistry,
  SceneManager,
} from '@/viewer';
import { useAnnotation } from '@/viewer';
import { InlineRename } from './InlineRename';
import styles from './AnnotationRow.module.css';

interface AnnotationRowProps {
  annotation: Annotation;
  selected: boolean;
  registry: AnnotationRegistry;
  manager: SceneManager;
  /** Renders the right-side value (e.g. "42.7 mm"). */
  renderValue: (a: Annotation) => string;
}

export function AnnotationRow({
  annotation,
  selected,
  registry,
  manager,
  renderValue,
}: AnnotationRowProps) {
  // Per-id subscription so opacity/label/value updates in-place.
  useAnnotation(registry, annotation.id);

  const [renaming, setRenaming] = useState(false);

  const flyTo = () => {
    registry.select(annotation.id);
    const box = annotation.getBoundingBox();
    if (!box.isEmpty()) {
      manager.fitToBox(box, 2.2);
    }
  };

  return (
    <div
      className={styles.row}
      data-selected={selected || undefined}
      onClick={(e) => {
        // Avoid triggering on icon-button clicks.
        if ((e.target as HTMLElement).closest('button')) return;
        flyTo();
      }}
    >
      {renaming ? (
        <InlineRename
          value={annotation.label}
          onCommit={(next) => {
            annotation.setLabel(next);
            setRenaming(false);
          }}
          onCancel={() => setRenaming(false)}
          className={styles.rename}
        />
      ) : (
        <span
          className={styles.label}
          title={annotation.label}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setRenaming(true);
          }}
        >
          {annotation.label}
        </span>
      )}

      <span className={styles.value}>{renderValue(annotation)}</span>

      <button
        type="button"
        className={styles.iconBtn}
        onClick={(e) => {
          e.stopPropagation();
          annotation.setVisible(!annotation.visible);
        }}
        aria-label={annotation.visible ? 'Hide annotation' : 'Show annotation'}
        aria-pressed={!annotation.visible}
        data-active={!annotation.visible || undefined}
      >
        {annotation.visible ? (
          <Eye size={13} strokeWidth={1.75} />
        ) : (
          <EyeOff size={13} strokeWidth={1.75} />
        )}
      </button>
      <button
        type="button"
        className={`${styles.iconBtn} ${styles.danger}`}
        onClick={(e) => {
          e.stopPropagation();
          registry.remove(annotation.id);
        }}
        aria-label="Remove annotation"
      >
        <Trash2 size={13} strokeWidth={1.75} />
      </button>
    </div>
  );
}
