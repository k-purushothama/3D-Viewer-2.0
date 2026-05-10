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
    setProgress(manager.stageAnimator.getProgress());

    let raf = 0;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const cur = manager.stageAnimator.getProgress();
      setProgress(cur);
      // Continue sampling while non-idle so the progress bar / dwell
      // indicator stays live.
      if (cur.state !== 'idle') raf = requestAnimationFrame(tick);
    };

    const offChange = manager.bus.on('stageChange', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    });

    raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      offChange();
    };
  }, [manager]);

  return progress;
}
