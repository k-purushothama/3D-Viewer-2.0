import { useEffect, useState } from 'react';
import type { SceneManager } from '../core/SceneManager';
import type { StageRegistry } from '../stages/StageRegistry';
import type { Stage } from '../stages/Stage';

export interface StageSnapshot {
  id: string;
  label: string;
  protected: boolean;
  memberCount: number;
}

function snapshot(stages: StageRegistry): {
  list: StageSnapshot[];
  activeId: string | null;
} {
  return {
    list: stages.list().map((s: Stage) => ({
      id: s.id,
      label: s.label,
      protected: s.protected,
      memberCount: s.memberCount(),
    })),
    activeId: stages.getActiveId(),
  };
}

/**
 * Live-subscribed view of the engine's StageRegistry. Re-renders on
 * stagesChanged / stageMembersChanged / stageChange events.
 */
export function useStages(manager: SceneManager | null): {
  stages: StageSnapshot[];
  activeId: string | null;
} {
  const [state, setState] = useState<{ list: StageSnapshot[]; activeId: string | null }>(
    () =>
      manager
        ? snapshot(manager.stages)
        : { list: [], activeId: null },
  );

  useEffect(() => {
    if (!manager) {
      setState({ list: [], activeId: null });
      return;
    }
    const sync = () => setState(snapshot(manager.stages));
    sync();
    const offs = [
      manager.bus.on('stagesChanged', sync),
      manager.bus.on('stageMembersChanged', sync),
      manager.bus.on('stageChange', sync),
    ];
    return () => offs.forEach((off) => off());
  }, [manager]);

  return { stages: state.list, activeId: state.activeId };
}
