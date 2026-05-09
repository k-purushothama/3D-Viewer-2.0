import { useEffect, useReducer, useState } from 'react';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import type { SceneObject } from '../scene/SceneObject';

/**
 * Subscribes to add/remove/cleared on the registry and returns the current
 * list of objects in the given stage. `changed` is intentionally NOT in the
 * dep list so per-row mutations (opacity / color) don't re-render the whole
 * sidebar — components that need to read mutable fields should use
 * useSceneObject below.
 */
export function useSceneObjects(
  registry: SceneObjectRegistry,
  stageId: string,
): SceneObject[] {
  const [objects, setObjects] = useState<SceneObject[]>(() =>
    registry.listByStage(stageId),
  );

  useEffect(() => {
    const sync = () => setObjects(registry.listByStage(stageId));
    sync();
    const offs = [
      registry.bus.on('added', sync),
      registry.bus.on('removed', sync),
      registry.bus.on('cleared', sync),
    ];
    return () => offs.forEach((off) => off());
  }, [registry, stageId]);

  return objects;
}

/**
 * Force-refresh hook for a single SceneObject row. Subscribes to the
 * registry's `changed` event filtered by id.
 */
export function useSceneObject(
  registry: SceneObjectRegistry,
  id: string,
): number {
  const [version, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const off = registry.bus.on('changed', (e) => {
      if (e.id === id) bump();
    });
    return off;
  }, [registry, id]);
  return version;
}
