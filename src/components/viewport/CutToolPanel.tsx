import { useEffect, useState } from 'react';
import { Loader2, Scissors, X } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import {
  type CutToolState,
  type CutSide,
  type CutMode,
  type CutBetweenStrategy,
} from '@/viewer';
import { useUIStore } from '@/store';
import { usePlanes } from '@/viewer';
import styles from './CutToolPanel.module.css';

export function CutToolPanel() {
  const { tools, registry, planes, setActiveTool } = useViewer();
  const tool = tools?.cut ?? null;
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage;
  const [state, setState] = useState<CutToolState | null>(() =>
    tool ? tool.getState() : null,
  );
  const { items: planeList } = usePlanes(planes, stageId);

  useEffect(() => {
    if (!tool) return;
    setState(tool.getState());
    return tool.onState((s) => setState(s));
  }, [tool]);

  if (!tool || !state) return null;
  const target = state.targetId ? registry?.get(state.targetId) : null;
  const plane = state.planeId ? planes?.get(state.planeId) : null;

  const canApply =
    !!state.targetId &&
    !!state.planeId &&
    !state.computing &&
    (state.mode === 'single' ||
      (!!state.planeBId && state.planeBId !== state.planeId));

  return (
    <div className={styles.panel} role="dialog" aria-label="Cut tool">
      <header className={styles.header}>
        <Scissors size={14} strokeWidth={1.75} className={styles.titleIcon} />
        <span className={styles.title}>Cut</span>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={() => setActiveTool('none')}
          aria-label="Exit Cut tool"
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

        <div className={styles.sideRow}>
          <span className={styles.sideLabel}>Mode</span>
          <ModeButton
            value="single"
            current={state.mode}
            onPick={(v) => tool.setMode(v)}
          >
            Single plane
          </ModeButton>
          <ModeButton
            value="between"
            current={state.mode}
            onPick={(v) => tool.setMode(v)}
          >
            Between two planes
          </ModeButton>
        </div>

        <div className={styles.slotRow}>
          <span className={styles.slotLabel}>
            {state.mode === 'between' ? 'Plane A' : 'Plane'}
          </span>
          {planeList.length === 0 ? (
            <span className={styles.slotValue} data-empty>
              Add a plane via the Geometry tab first
            </span>
          ) : (
            <select
              className={styles.select}
              value={state.planeId ?? ''}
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

        {state.mode === 'between' && (
          <div className={styles.slotRow}>
            <span className={styles.slotLabel}>Plane B</span>
            {planeList.length < 2 ? (
              <span className={styles.slotValue} data-empty>
                Need at least two planes for a slab cut
              </span>
            ) : (
              <select
                className={styles.select}
                value={state.planeBId ?? ''}
                onChange={(e) =>
                  tool.setPlaneB(e.currentTarget.value || null)
                }
              >
                <option value="">— choose a second plane —</option>
                {planeList
                  .filter((p) => p.id !== state.planeId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
              </select>
            )}
          </div>
        )}

        {state.mode === 'single' && (
          <div className={styles.sideRow}>
            <span className={styles.sideLabel}>Keep</span>
            <SideButton
              value="positive"
              current={state.side}
              onPick={(v) => tool.setSide(v)}
            >
              +n side
            </SideButton>
            <SideButton
              value="negative"
              current={state.side}
              onPick={(v) => tool.setSide(v)}
            >
              −n side
            </SideButton>
            {plane && (
              <span className={styles.planeHint} title={`Normal: ${plane.label}`}>
                ({plane.label})
              </span>
            )}
          </div>
        )}

        {state.mode === 'between' && (
          <div className={styles.strategyRow}>
            <span className={styles.sideLabel}>Strategy</span>
            <div className={styles.strategyStack}>
              <StrategyButton
                value="slab"
                current={state.betweenStrategy}
                onPick={(v) => tool.setBetweenStrategy(v)}
                title="Keep only the segment between the two planes — everything outside is excised."
              >
                Keep segment
              </StrategyButton>
              <StrategyButton
                value="normals"
                current={state.betweenStrategy}
                onPick={(v) => tool.setBetweenStrategy(v)}
                title="Excise the segment between the two planes — keep everything outside."
              >
                Excise segment
              </StrategyButton>
            </div>
          </div>
        )}

        {state.mode === 'between' && (
          <p className={styles.hint}>
            {state.betweenStrategy === 'slab'
              ? 'Keeps the segment between Plane A and Plane B; everything outside is excised.'
              : 'Excises the segment between the two planes and keeps the rest — e.g. removing a wedge of bone for an osteotomy.'}
          </p>
        )}

        {state.computing && (
          <div className={styles.status}>
            <Loader2 size={13} strokeWidth={2} className={styles.spin} />
            <span>Cutting…</span>
          </div>
        )}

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
            disabled={!canApply}
            onClick={() => void tool.apply()}
          >
            Apply Cut
          </button>
        </div>

        <p className={styles.hint}>
          The result replaces the mesh's geometry. Cmd+Z to undo.
        </p>
      </div>
    </div>
  );
}

interface SideButtonProps {
  value: CutSide;
  current: CutSide;
  onPick: (v: CutSide) => void;
  children: React.ReactNode;
}

function SideButton({ value, current, onPick, children }: SideButtonProps) {
  return (
    <button
      type="button"
      className={styles.sideBtn}
      data-active={value === current || undefined}
      onClick={() => onPick(value)}
    >
      {children}
    </button>
  );
}

interface ModeButtonProps {
  value: CutMode;
  current: CutMode;
  onPick: (v: CutMode) => void;
  children: React.ReactNode;
}

function ModeButton({ value, current, onPick, children }: ModeButtonProps) {
  return (
    <button
      type="button"
      className={styles.sideBtn}
      data-active={value === current || undefined}
      onClick={() => onPick(value)}
    >
      {children}
    </button>
  );
}

interface StrategyButtonProps {
  value: CutBetweenStrategy;
  current: CutBetweenStrategy;
  onPick: (v: CutBetweenStrategy) => void;
  children: React.ReactNode;
  title?: string;
}

function StrategyButton({
  value,
  current,
  onPick,
  children,
  title,
}: StrategyButtonProps) {
  return (
    <button
      type="button"
      className={styles.sideBtn}
      data-active={value === current || undefined}
      onClick={() => onPick(value)}
      title={title}
    >
      {children}
    </button>
  );
}
