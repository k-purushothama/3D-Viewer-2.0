import { useEffect, useState } from 'react';
import { Play, Plus, Settings2, Square } from 'lucide-react';
import { useUIStore, useStageStore } from '@/store';
import { useViewer } from '@/app/ViewerProvider';
import { useStageAnimation } from '@/viewer';
import { StageSettingsModal } from './StageSettingsModal';
import styles from './StageToggle.module.css';

export function StageToggle() {
  const { manager } = useViewer();
  const activeStage = useUIStore((s) => s.activeStage);
  const setActiveStage = useUIStore((s) => s.setActiveStage);
  const ids = useStageStore((s) => s.ids);
  const byId = useStageStore((s) => s.byId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const animation = useStageAnimation(manager);
  const isAnimating = animation.state !== 'idle';

  const onCreateStage = () => {
    if (!manager) return;
    const existing = manager.stages.list().length;
    const id = `stage-${Date.now().toString(36)}`;
    manager.stages.createStage({
      id,
      label: `Stage ${existing + 1}`,
      protected: false,
    });
    // Seed the new stage with all current objects at their active-stage pose,
    // so it matches the scene (and a loop animation never transitions into a
    // blank stage). Membership can be narrowed later in Stage Settings.
    const activeId = manager.stages.getActiveId();
    const activeStage = activeId ? manager.stages.getStage(activeId) : null;
    for (const obj of manager.sceneObjects.list()) {
      const m = activeStage?.getMember(obj.id);
      manager.stages.addObjectToStage(
        id,
        obj.id,
        m
          ? {
              visible: m.visible,
              position: [...m.position] as [number, number, number],
              quaternion: [...m.quaternion] as [number, number, number, number],
              scale: [...m.scale] as [number, number, number],
            }
          : undefined,
      );
    }
    setActiveStage(id);
  };

  const onPlayLoop = () => {
    if (!manager) return;
    if (animation.state !== 'idle') {
      manager.stageAnimator.stop();
      return;
    }
    if (ids.length < 2) return;
    manager.stageAnimator.playLoop();
  };

  // Close the modal if the active stage gets removed by another flow.
  useEffect(() => {
    if (!manager) setSettingsOpen(false);
  }, [manager]);

  return (
    <div
      className={styles.toggle}
      role="radiogroup"
      aria-label="Surgical stage"
    >
      {ids.map((id) => {
        const meta = byId[id];
        if (!meta) return null;
        const active = activeStage === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            data-active={active || undefined}
            onClick={() => setActiveStage(id)}
            className={styles.segment}
            title={`${meta.label} · ${meta.memberCount} object${meta.memberCount === 1 ? '' : 's'}`}
          >
            {meta.label}
          </button>
        );
      })}

      <span className={styles.divider} aria-hidden />

      <button
        type="button"
        className={styles.iconBtn}
        onClick={onPlayLoop}
        title={isAnimating ? 'Stop animation' : 'Play loop through stages'}
        aria-label={isAnimating ? 'Stop animation' : 'Play loop through stages'}
        disabled={ids.length < 2 && !isAnimating}
        data-active={isAnimating || undefined}
      >
        {isAnimating ? (
          <Square size={11} strokeWidth={2.5} />
        ) : (
          <Play size={12} strokeWidth={2.5} />
        )}
      </button>

      <button
        type="button"
        className={styles.iconBtn}
        onClick={onCreateStage}
        title="Add stage"
        aria-label="Add stage"
      >
        <Plus size={13} strokeWidth={2} />
      </button>

      <button
        type="button"
        className={styles.iconBtn}
        onClick={() => setSettingsOpen((v) => !v)}
        title="Stage settings"
        aria-label="Stage settings"
        data-active={settingsOpen || undefined}
      >
        <Settings2 size={13} strokeWidth={2} />
      </button>

      <StageSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
