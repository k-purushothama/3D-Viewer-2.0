import { useUIStore } from '@/store';
import type { Stage } from '@/store';
import styles from './StageToggle.module.css';

interface SegmentDef {
  id: Stage;
  label: string;
}

const SEGMENTS: SegmentDef[] = [
  { id: 'preOp', label: 'Pre-Op' },
  { id: 'postOp', label: 'Post-Op' },
];

export function StageToggle() {
  const activeStage = useUIStore((s) => s.activeStage);
  const setActiveStage = useUIStore((s) => s.setActiveStage);

  return (
    <div
      className={styles.toggle}
      role="radiogroup"
      aria-label="Surgical stage"
    >
      {SEGMENTS.map((seg) => {
        const active = activeStage === seg.id;
        return (
          <button
            key={seg.id}
            type="button"
            role="radio"
            aria-checked={active}
            data-active={active || undefined}
            onClick={() => setActiveStage(seg.id)}
            className={styles.segment}
          >
            {seg.label}
          </button>
        );
      })}
    </div>
  );
}
