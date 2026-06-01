import { useEffect, useState } from 'react';
import type { SceneManager } from '../core/SceneManager';
import type { AnimationProgress } from '../stages/StageAnimator';

const IDLE: AnimationProgress = {
  state: 'idle',
  fromStageId: null,
  toStageId: null,
  t: 0,
  speed: 1,
  loop: false,
  dwellMs: 3000,
};

/**
 * Live-subscribed snapshot of the StageAnimator. Re-renders whenever the
 * animator emits progress (state/t/speed changes) or while it's actively
 * playing/dwelling (progress bar / dwell countdown).
 */
export function useStageAnimation(manager: SceneManager | null): AnimationProgress {
  const [progress, setProgress] = useState<AnimationProgress>(() =>
    manager ? manager.stageAnimator.getProgress() : IDLE,
  );

  useEffect(() => {
    if (!manager) {
      setProgress(IDLE);
      return;
    }

    let raf = 0;
    let cancelled = false;
    let last: AnimationProgress | null = null;

    // Only a change the UI can actually show should cost a React render: the
    // progress bar reads `Math.round(t*100)`, so sub-percent ticks are noise.
    // This keeps the bar smooth while costing nothing when idle/dwelling.
    const sameView = (a: AnimationProgress, b: AnimationProgress): boolean =>
      a.state === b.state &&
      a.fromStageId === b.fromStageId &&
      a.toStageId === b.toStageId &&
      a.loop === b.loop &&
      a.dwellMs === b.dwellMs &&
      a.speed === b.speed &&
      Math.round(a.t * 100) === Math.round(b.t * 100);

    const poll = () => {
      if (cancelled) return;
      const cur = manager.stageAnimator.getProgress();
      if (!last || !sameView(last, cur)) {
        last = cur;
        setProgress(cur);
      }
      raf = requestAnimationFrame(poll);
    };

    raf = requestAnimationFrame(poll);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [manager]);

  return progress;
}
