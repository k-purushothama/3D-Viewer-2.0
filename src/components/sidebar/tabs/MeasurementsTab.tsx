import { useMemo } from 'react';
import {
  MessageSquare,
  PenLine,
  Ruler,
  Spline as SplineIcon,
  Triangle,
} from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { useUIStore } from '@/store';
import {
  useAnnotations,
  type Annotation,
  type DistanceAnnotation,
  type AngleAnnotation,
  type SplineAnnotation,
  type NoteAnnotation,
} from '@/viewer';
import { AnnotationGroup } from './AnnotationGroup';
import styles from './MeasurementsTab.module.css';

export function MeasurementsTab() {
  const { annotations, manager, setActiveTool, activeToolId } = useViewer();
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage === 'preOp' ? 'preOp' : 'postOp';
  const { items, selectedId } = useAnnotations(annotations, stageId);

  const groups = useMemo(
    () => ({
      distance: items.filter((a) => a.kind === 'distance'),
      angle: items.filter((a) => a.kind === 'angle'),
      spline: items.filter((a) => a.kind === 'spline'),
      note3d: items.filter((a) => a.kind === 'note3d'),
    }),
    [items],
  );

  if (!annotations || !manager) {
    return (
      <div className={styles.empty}>
        <div className={styles.icon}>
          <Ruler size={28} strokeWidth={1.5} />
        </div>
        <p className={styles.title}>Measurements not ready</p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className={styles.empty}>
        <div className={styles.icon}>
          <Ruler size={28} strokeWidth={1.5} />
        </div>
        <p className={styles.title}>No measurements yet</p>
        <p className={styles.hint}>
          Pick a tool to start placing — distance, angle, spline, or note.
        </p>
        <div className={styles.quickRow}>
          <QuickButton
            label="Distance"
            Icon={PenLine}
            active={activeToolId === 'distance'}
            onClick={() => setActiveTool('distance')}
          />
          <QuickButton
            label="Angle"
            Icon={Triangle}
            active={activeToolId === 'angle'}
            onClick={() => setActiveTool('angle')}
          />
          <QuickButton
            label="Spline"
            Icon={SplineIcon}
            active={activeToolId === 'spline'}
            onClick={() => setActiveTool('spline')}
          />
          <QuickButton
            label="Note"
            Icon={MessageSquare}
            active={activeToolId === 'note3d'}
            onClick={() => setActiveTool('note3d')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <AnnotationGroup
        title="Distance"
        Icon={PenLine}
        items={groups.distance}
        selectedId={selectedId}
        registry={annotations}
        manager={manager}
        renderValue={(a: Annotation) =>
          `${(a as DistanceAnnotation).distance.toFixed(1)} mm`
        }
      />
      <AnnotationGroup
        title="Angle"
        Icon={Triangle}
        items={groups.angle}
        selectedId={selectedId}
        registry={annotations}
        manager={manager}
        renderValue={(a: Annotation) =>
          `${(a as AngleAnnotation).degrees.toFixed(1)}°`
        }
      />
      <AnnotationGroup
        title="Spline"
        Icon={SplineIcon}
        items={groups.spline}
        selectedId={selectedId}
        registry={annotations}
        manager={manager}
        renderValue={(a: Annotation) => {
          const s = a as SplineAnnotation;
          return `${s.totalLength.toFixed(1)} mm · ${s.points.length} pts`;
        }}
      />
      <AnnotationGroup
        title="Notes"
        Icon={MessageSquare}
        items={groups.note3d}
        selectedId={selectedId}
        registry={annotations}
        manager={manager}
        renderValue={(a: Annotation) => truncate((a as NoteAnnotation).text, 32)}
      />
    </div>
  );
}

function truncate(text: string, max: number): string {
  if (!text) return '(empty)';
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

interface QuickButtonProps {
  label: string;
  Icon: typeof Ruler;
  active: boolean;
  onClick: () => void;
}

function QuickButton({ label, Icon, active, onClick }: QuickButtonProps) {
  return (
    <button
      type="button"
      className={styles.quickBtn}
      data-active={active || undefined}
      onClick={onClick}
    >
      <Icon size={14} strokeWidth={1.75} />
      <span>{label}</span>
    </button>
  );
}
