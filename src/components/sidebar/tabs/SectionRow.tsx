import { Trash2 } from 'lucide-react';
import * as Slider from '@radix-ui/react-slider';
import { useViewer } from '@/app/ViewerProvider';
import type { Section } from '@/viewer';
import styles from './SectionRow.module.css';

interface SectionRowProps {
  section: Section;
}

export function SectionRow({ section }: SectionRowProps) {
  const { sections, planes } = useViewer();
  const plane = planes?.get(section.planeId);
  const planeLabel = plane?.label ?? '(plane removed)';
  const scopeLabel =
    section.scope === 'stage'
      ? 'Stage'
      : `${section.scope.objectIds.length} object${section.scope.objectIds.length === 1 ? '' : 's'}`;

  return (
    <div className={styles.row}>
      <div className={styles.head}>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={section.enabled}
          onChange={(e) => section.setEnabled(e.currentTarget.checked)}
          aria-label="Enable section"
        />
        <span className={styles.label} title={planeLabel}>
          {planeLabel}
        </span>
        <span className={styles.meta}>
          {section.side === 'positive' ? '+n' : '−n'} · {scopeLabel}
        </span>
        <button
          type="button"
          className={`${styles.iconBtn} ${styles.danger}`}
          onClick={() => sections?.remove(section.id)}
          aria-label="Remove section"
        >
          <Trash2 size={13} strokeWidth={1.75} />
        </button>
      </div>

      <div className={styles.controls}>
        <span className={styles.controlLabel}>Side</span>
        <div className={styles.sideToggle}>
          <button
            type="button"
            className={styles.sideBtn}
            data-active={section.side === 'positive' || undefined}
            onClick={() => section.setSide('positive')}
          >
            +n
          </button>
          <button
            type="button"
            className={styles.sideBtn}
            data-active={section.side === 'negative' || undefined}
            onClick={() => section.setSide('negative')}
          >
            −n
          </button>
        </div>
      </div>

      <div className={styles.controls}>
        <span className={styles.controlLabel}>Offset</span>
        <Slider.Root
          className={styles.slider}
          value={[section.offset]}
          min={-100}
          max={100}
          step={0.5}
          onValueChange={([v]) => section.setOffset(v ?? 0)}
          aria-label="Section offset along normal"
        >
          <Slider.Track className={styles.sliderTrack}>
            <Slider.Range className={styles.sliderRange} />
          </Slider.Track>
          <Slider.Thumb className={styles.sliderThumb} />
        </Slider.Root>
        <span className={styles.value}>{section.offset.toFixed(1)} mm</span>
      </div>
    </div>
  );
}
