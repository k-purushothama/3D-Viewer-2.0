import { useEffect, useState } from 'react';
import * as Slider from '@radix-ui/react-slider';
import { Layers, X } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { type SectionSide, type SectionToolEvents, usePlanes } from '@/viewer';
import { useUIStore, toast } from '@/store';
import styles from './SectionToolPanel.module.css';

type SectionScope = 'stage' | 'selected';

export function SectionToolPanel() {
  const { tools, planes, registry, selection, setActiveTool } = useViewer();
  const tool = tools?.section ?? null;
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage === 'preOp' ? 'preOp' : 'postOp';
  const [state, setState] = useState<SectionToolEvents['state'] | null>(() =>
    tool ? tool.getState() : null,
  );
  const { items: planeList } = usePlanes(planes, stageId);

  useEffect(() => {
    if (!tool) return;
    setState(tool.getState());
    return tool.onState((s) => setState(s));
  }, [tool]);

  if (!tool || !state) return null;
  const selectedId = selection?.getId() ?? null;
  const selectedObj = selectedId ? registry?.get(selectedId) : null;
  const planeChosen = !!state.selectedPlaneId;

  const onApply = () => {
    const ok = tool.apply();
    if (ok) {
      toast.success('Section added — open the Geometry tab to edit it.');
      setActiveTool('none');
    } else if (!planeChosen) {
      toast.warning('Select a plane first.');
    }
  };

  return (
    <div className={styles.panel} role="dialog" aria-label="Section tool">
      <header className={styles.header}>
        <Layers size={14} strokeWidth={1.75} className={styles.titleIcon} />
        <span className={styles.title}>Section</span>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={() => setActiveTool('none')}
          aria-label="Exit Section tool"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </header>

      <div className={styles.body}>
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

        <div className={styles.row}>
          <span className={styles.label}>Keep</span>
          <SideButton
            value="positive"
            current={state.side}
            onPick={(v) => tool.setSide(v)}
          >
            +n
          </SideButton>
          <SideButton
            value="negative"
            current={state.side}
            onPick={(v) => tool.setSide(v)}
          >
            −n
          </SideButton>
        </div>

        <div className={styles.row}>
          <span className={styles.label}>Scope</span>
          <ScopeButton
            value="stage"
            current={state.scope}
            onPick={(v) => tool.setScope(v)}
          >
            Whole stage
          </ScopeButton>
          <ScopeButton
            value="selected"
            current={state.scope}
            onPick={(v) => tool.setScope(v)}
            disabled={!selectedObj}
          >
            Selected only
          </ScopeButton>
        </div>

        <div className={styles.row}>
          <span className={styles.label}>Offset</span>
          <Slider.Root
            className={styles.slider}
            value={[state.offset]}
            min={-100}
            max={100}
            step={0.5}
            onValueChange={([v]) => tool.setOffset(v ?? 0)}
            aria-label="Offset along plane normal"
          >
            <Slider.Track className={styles.sliderTrack}>
              <Slider.Range className={styles.sliderRange} />
            </Slider.Track>
            <Slider.Thumb className={styles.sliderThumb} />
          </Slider.Root>
          <span className={styles.value}>
            {state.offset.toFixed(1)} mm
          </span>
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
          Live preview clips geometry while this panel is open. Apply to keep
          the section after closing the tool.
        </p>
      </div>
    </div>
  );
}

interface SideButtonProps {
  value: SectionSide;
  current: SectionSide;
  onPick: (v: SectionSide) => void;
  children: React.ReactNode;
}

function SideButton({ value, current, onPick, children }: SideButtonProps) {
  return (
    <button
      type="button"
      className={styles.pill}
      data-active={value === current || undefined}
      onClick={() => onPick(value)}
    >
      {children}
    </button>
  );
}

interface ScopeButtonProps {
  value: SectionScope;
  current: SectionScope;
  onPick: (v: SectionScope) => void;
  disabled?: boolean;
  children: React.ReactNode;
}

function ScopeButton({
  value,
  current,
  onPick,
  disabled,
  children,
}: ScopeButtonProps) {
  return (
    <button
      type="button"
      className={styles.pill}
      data-active={value === current || undefined}
      disabled={disabled}
      onClick={() => onPick(value)}
    >
      {children}
    </button>
  );
}
