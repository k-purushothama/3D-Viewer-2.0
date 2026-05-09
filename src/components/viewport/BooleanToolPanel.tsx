import { useEffect, useState } from 'react';
import { ArrowLeftRight, Loader2, X } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import {
  type BooleanOp,
  type BooleanToolState,
  type ResultMode,
} from '@/viewer';
import styles from './BooleanToolPanel.module.css';

export function BooleanToolPanel() {
  const { tools, registry, setActiveTool } = useViewer();
  const tool = tools?.boolean ?? null;
  const [state, setState] = useState<BooleanToolState | null>(() =>
    tool ? tool.getState() : null,
  );

  useEffect(() => {
    if (!tool) {
      setState(null);
      return;
    }
    setState(tool.getState());
    return tool.onState((s) => setState(s));
  }, [tool]);

  if (!tool || !state) return null;
  const a = state.aId ? registry?.get(state.aId) : null;
  const b = state.bId ? registry?.get(state.bId) : null;

  return (
    <div className={styles.panel} role="dialog" aria-label="Boolean operation">
      <header className={styles.header}>
        <span className={styles.step}>
          Step {stepNumber(state.step)} of 3
        </span>
        <span className={styles.title}>{stepTitle(state.step)}</span>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={() => setActiveTool('none')}
          aria-label="Exit Boolean tool"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </header>

      <div className={styles.body}>
        <div className={styles.operandRow}>
          <OperandSlot
            label="A"
            name={a?.fileName ?? null}
            active={state.step === 'pick-a'}
          />
          <OperandSlot
            label="B"
            name={b?.fileName ?? null}
            active={state.step === 'pick-b'}
          />
        </div>

        {state.step === 'choose-op' && (
          <>
            <div className={styles.opRow}>
              <OpButton
                label="∪"
                title="Union (1)"
                active={state.op === 'union'}
                onClick={() => tool.setOp('union')}
              />
              <OpButton
                label="−"
                title="Subtract A − B (2)"
                active={state.op === 'subtract'}
                onClick={() => tool.setOp('subtract')}
              />
              <OpButton
                label="∩"
                title="Intersect (3)"
                active={state.op === 'intersect'}
                onClick={() => tool.setOp('intersect')}
              />
              <button
                type="button"
                className={styles.swapBtn}
                title="Swap A ↔ B (Tab)"
                onClick={() => tool.swap()}
              >
                <ArrowLeftRight size={13} strokeWidth={1.75} />
              </button>
            </div>

            <div className={styles.modeRow}>
              <span className={styles.modeLabel}>Result</span>
              <ModeButton
                label="Add new"
                value="keep-all"
                current={state.resultMode}
                onPick={(m) => tool.setResultMode(m)}
              />
              <ModeButton
                label="Replace A"
                value="replace-a"
                current={state.resultMode}
                onPick={(m) => tool.setResultMode(m)}
              />
            </div>

            {state.computing && (
              <div className={styles.status}>
                <Loader2 size={13} strokeWidth={2} className={styles.spin} />
                <span>Computing preview…</span>
              </div>
            )}

            {!state.computing && state.emptyResult && (
              <div className={styles.warn}>
                Result is empty — these meshes don't overlap.
              </div>
            )}

            {!state.computing &&
              !state.emptyResult &&
              (state.preflight.aWatertight === false ||
                state.preflight.bWatertight === false) && (
                <div className={styles.warn}>
                  Non-watertight input{' '}
                  {state.preflight.aWatertight === false &&
                    state.preflight.bWatertight === false
                      ? '(both)'
                      : state.preflight.aWatertight === false
                        ? '(A)'
                        : '(B)'}{' '}
                  — result may have holes.
                </div>
              )}

            <div className={styles.applyRow}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => tool.back()}
              >
                Back
              </button>
              <button
                type="button"
                className={styles.applyBtn}
                disabled={
                  !state.op ||
                  state.computing ||
                  state.emptyResult
                }
                onClick={() => void tool.apply()}
              >
                Apply
              </button>
            </div>
          </>
        )}

        {state.step !== 'choose-op' && (
          <p className={styles.hint}>
            {state.step === 'pick-a'
              ? 'Click any loaded mesh, primitive, or derived object.'
              : 'Click a different mesh to use as B. Esc to go back.'}
          </p>
        )}
      </div>
    </div>
  );
}

function stepNumber(step: BooleanToolState['step']): number {
  if (step === 'pick-a') return 1;
  if (step === 'pick-b') return 2;
  return 3;
}

function stepTitle(step: BooleanToolState['step']): string {
  if (step === 'pick-a') return 'Click the first mesh';
  if (step === 'pick-b') return 'Click the second mesh';
  return 'Operation';
}

interface OperandSlotProps {
  label: 'A' | 'B';
  name: string | null;
  active: boolean;
}

function OperandSlot({ label, name, active }: OperandSlotProps) {
  return (
    <div className={styles.slot} data-active={active || undefined}>
      <span className={styles.slotBadge}>{label}</span>
      <span className={styles.slotName} title={name ?? ''}>
        {name ?? '—'}
      </span>
    </div>
  );
}

interface OpButtonProps {
  label: string;
  title: string;
  active: boolean;
  onClick: () => void;
}

function OpButton({ label, title, active, onClick }: OpButtonProps) {
  return (
    <button
      type="button"
      className={styles.opBtn}
      data-active={active || undefined}
      onClick={onClick}
      title={title}
    >
      {label}
    </button>
  );
}

interface ModeButtonProps {
  label: string;
  value: ResultMode;
  current: ResultMode;
  onPick: (m: ResultMode) => void;
}

function ModeButton({ label, value, current, onPick }: ModeButtonProps) {
  return (
    <button
      type="button"
      className={styles.modeBtn}
      data-active={value === current || undefined}
      onClick={() => onPick(value)}
    >
      {label}
    </button>
  );
}

// Suppress unused-import warning for BooleanOp — kept for type exports.
export type { BooleanOp };
