import * as Slider from '@radix-ui/react-slider';
import { Pause, Play, Repeat, Square, Timer } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { useStageAnimation } from '@/viewer';
import { useStageStore } from '@/store';
import styles from './StageAnimationBar.module.css';

export function StageAnimationBar() {
  const { manager } = useViewer();
  const progress = useStageAnimation(manager);
  const byId = useStageStore((s) => s.byId);

  // NOTE: don't add hooks below this line — the early-return must come last
  // among hook-equivalent code so React's hook order stays stable.
  if (progress.state === 'idle') return null;

  const fromLabel =
    progress.fromStageId && byId[progress.fromStageId]
      ? byId[progress.fromStageId]!.label
      : null;
  const toLabel =
    progress.toStageId && byId[progress.toStageId]
      ? byId[progress.toStageId]!.label
      : null;

  const isPlaying = progress.state === 'playing';
  const isPaused = progress.state === 'paused';
  const isDwelling = progress.state === 'dwelling';
  const statusLabel = isDwelling ? 'Holding' : isPaused ? 'Paused' : 'Playing';
  const dwellSeconds = (progress.dwellMs / 1000).toFixed(1);

  const onPlayPause = () => {
    if (!manager) return;
    if (isPlaying || isDwelling) manager.stageAnimator.pause();
    else if (isPaused) manager.stageAnimator.resume();
  };

  const onStop = () => manager?.stageAnimator.stop();
  const onToggleLoop = () =>
    manager?.stageAnimator.setLoop(!progress.loop);

  const onSpeedChange = (value: number[]) => {
    const v = value[0];
    if (typeof v === 'number') manager?.stageAnimator.setSpeed(v);
  };

  const onDwellChange = (value: number[]) => {
    const v = value[0];
    if (typeof v === 'number') manager?.stageAnimator.setDwellMs(v);
  };

  return (
    <div className={styles.bar} role="region" aria-label="Stage animation">
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={onPlayPause}
          title={isPaused ? 'Resume' : 'Pause'}
          aria-label={isPaused ? 'Resume' : 'Pause'}
        >
          {isPaused ? (
            <Play size={13} strokeWidth={2.5} />
          ) : (
            <Pause size={13} strokeWidth={2.5} />
          )}
        </button>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={onStop}
          title="Stop animation"
          aria-label="Stop animation"
        >
          <Square size={12} strokeWidth={2.5} />
        </button>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={onToggleLoop}
          title={progress.loop ? 'Loop is on — click to disable' : 'Enable loop'}
          aria-label="Toggle loop"
          data-active={progress.loop || undefined}
        >
          <Repeat size={12} strokeWidth={2.5} />
        </button>
      </div>

      <div className={styles.statusBlock}>
        <div className={styles.statusLine}>
          <span className={styles.statusLabel}>{statusLabel}</span>
          {fromLabel && toLabel && (
            <>
              <span className={styles.stageName}>{fromLabel}</span>
              <span className={styles.arrow}>→</span>
              <span className={styles.stageName}>{toLabel}</span>
            </>
          )}
        </div>
        <div
          className={styles.progressTrack}
          aria-hidden="true"
          data-state={progress.state}
        >
          <div
            className={styles.progressFill}
            style={{ width: `${Math.round(progress.t * 100)}%` }}
          />
        </div>
      </div>

      <div className={styles.sliderGroup} aria-label="Speed">
        <span className={styles.sliderLabel}>Speed</span>
        <Slider.Root
          className={styles.sliderRoot}
          value={[progress.speed]}
          min={0.1}
          max={4}
          step={0.1}
          onValueChange={onSpeedChange}
          aria-label="Animation speed"
        >
          <Slider.Track className={styles.sliderTrack}>
            <Slider.Range className={styles.sliderRange} />
          </Slider.Track>
          <Slider.Thumb className={styles.sliderThumb} />
        </Slider.Root>
        <span className={styles.sliderValue}>{progress.speed.toFixed(1)}×</span>
      </div>

      <div className={styles.sliderGroup} aria-label="Hold time">
        <Timer size={12} strokeWidth={2} className={styles.timerIcon} />
        <Slider.Root
          className={styles.sliderRoot}
          value={[progress.dwellMs]}
          min={0}
          max={8000}
          step={250}
          onValueChange={onDwellChange}
          aria-label="Hold time between stages"
        >
          <Slider.Track className={styles.sliderTrack}>
            <Slider.Range className={styles.sliderRange} />
          </Slider.Track>
          <Slider.Thumb className={styles.sliderThumb} />
        </Slider.Root>
        <span className={styles.sliderValue}>{dwellSeconds}s</span>
      </div>
    </div>
  );
}
