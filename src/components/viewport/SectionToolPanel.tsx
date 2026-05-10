import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import * as Slider from '@radix-ui/react-slider';
import { Layers, X } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { type SectionSide, type SectionToolEvents, usePlanes } from '@/viewer';
import { useUIStore, toast } from '@/store';
import styles from './SectionToolPanel.module.css';

type SectionScope = 'stage' | 'selected';

export function SectionToolPanel() {
  const { tools, manager, planes, registry, selection, setActiveTool } = useViewer();
  const tool = tools?.section ?? null;
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage;
  const [state, setState] = useState<SectionToolEvents['state'] | null>(() =>
    tool ? tool.getState() : null,
  );
  const { items: planeList } = usePlanes(planes, stageId);

  useEffect(() => {
    if (!tool) return;
    setState(tool.getState());
    return tool.onState((s) => setState(s));
  }, [tool]);

  // Compute slider min/max from the bounding-box extent along the chosen
  // plane's normal so the user can scrub all the way through any object,
  // however large. A 5mm pad lets them go just past either end too.
  const offsetRange = useMemo(() => {
    const fallback = { min: -100, max: 100 };
    if (!manager || !state?.selectedPlaneId || !planes) return fallback;
    const plane = planes.get(state.selectedPlaneId);
    if (!plane) return fallback;
    const box = manager.stages.getActiveBoundingBox();
    if (box.isEmpty()) return fallback;

    const corners: THREE.Vector3[] = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.min.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z),
    ];
    let min = Infinity;
    let max = -Infinity;
    const p = plane.point;
    const n = plane.normal;
    for (const c of corners) {
      const d = (c.x - p.x) * n.x + (c.y - p.y) * n.y + (c.z - p.z) * n.z;
      if (d < min) min = d;
      if (d > max) max = d;
    }
    const PAD = 5;
    return {
      min: Math.floor(min - PAD),
      max: Math.ceil(max + PAD),
    };
  }, [manager, planes, state?.selectedPlaneId]);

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
            value={[
              Math.max(offsetRange.min, Math.min(offsetRange.max, state.offset)),
            ]}
            min={offsetRange.min}
            max={offsetRange.max}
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
