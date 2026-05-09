import { useEffect, useState } from 'react';
import { FlipHorizontal2, X } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { type MirrorMode, usePlanes } from '@/viewer';
import { useUIStore, toast } from '@/store';
import styles from './MirrorToolPanel.module.css';

export function MirrorToolPanel() {
  const { tools, registry, planes, setActiveTool } = useViewer();
  const tool = tools?.mirror ?? null;
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage === 'preOp' ? 'preOp' : 'postOp';
  const [state, setState] = useState(() => (tool ? tool.getState() : null));
  const { items: planeList } = usePlanes(planes, stageId);

  useEffect(() => {
    if (!tool) return;
    setState(tool.getState());
    return tool.onState((s) => setState(s));
  }, [tool]);

  if (!tool || !state) return null;
  const target = state.selectedObjectId
    ? registry?.get(state.selectedObjectId)
    : null;
  const plane = state.selectedPlaneId
    ? planes?.get(state.selectedPlaneId)
    : null;

  const onApply = () => {
    const ok = tool.apply();
    if (ok) {
      const verb = state.mode === 'replace' ? 'mirrored' : 'duplicated';
      toast.success(`${target?.fileName ?? 'Object'} ${verb} about ${plane?.label ?? 'plane'}.`);
    } else if (!target) {
      toast.warning('Select a mesh first.');
    } else if (!plane) {
      toast.warning('Select a plane first.');
    }
  };

  return (
    <div className={styles.panel} role="dialog" aria-label="Mirror tool">
      <header className={styles.header}>
        <FlipHorizontal2
          size={14}
          strokeWidth={1.75}
          className={styles.titleIcon}
        />
        <span className={styles.title}>Mirror</span>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={() => setActiveTool('none')}
          aria-label="Exit Mirror tool"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </header>

      <div className={styles.body}>
        <div className={styles.slotRow}>
          <span className={styles.slotLabel}>Mesh</span>
          <span
            className={styles.slotValue}
            data-empty={!target || undefined}
            title={target?.fileName ?? ''}
          >
            {target ? target.fileName : 'Click a mesh in the viewport'}
          </span>
        </div>

        <div className={styles.slotRow}>
          <span className={styles.slotLabel}>Plane</span>
          {planeList.length === 0 ? (
            <span className={styles.slotValue} data-empty>
              Add a plane via the Geometry tab first
            </span>
          ) : (
            <select
              className={styles.select}
              value={state.selectedPlaneId ?? ''}
              onChange={(e) => tool.setPlane(e.currentTarget.value || null)}
            >
              <option value="">— choose a plane —</option>
              {planeList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className={styles.modeRow}>
          <span className={styles.modeLabel}>Mode</span>
          <ModeButton
            value="replace"
            current={state.mode}
            onPick={(m) => tool.setMode(m)}
          >
            Replace
          </ModeButton>
          <ModeButton
            value="duplicate"
            current={state.mode}
            onPick={(m) => tool.setMode(m)}
          >
            Duplicate
          </ModeButton>
        </div>

        <div className={styles.applyRow}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={() => setActiveTool('none')}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.applyBtn}
            disabled={!state.canApply}
            onClick={onApply}
          >
            Apply
          </button>
        </div>

        <p className={styles.hint}>
          {state.mode === 'replace'
            ? 'Replaces the original mesh with its reflection.'
            : 'Adds a new mesh — the reflected copy.'}{' '}
          Cmd+Z to undo.
        </p>
      </div>
    </div>
  );
}

interface ModeButtonProps {
  value: MirrorMode;
  current: MirrorMode;
  onPick: (m: MirrorMode) => void;
  children: React.ReactNode;
}

function ModeButton({ value, current, onPick, children }: ModeButtonProps) {
  return (
    <button
      type="button"
      className={styles.modeBtn}
      data-active={value === current || undefined}
      onClick={() => onPick(value)}
    >
      {children}
    </button>
  );
}
