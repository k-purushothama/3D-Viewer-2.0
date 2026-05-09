import { useEffect, useReducer, useState } from 'react';
import type { AnnotationRegistry } from '../annotations/AnnotationRegistry';
import type { Annotation } from '../annotations/Annotation';

/**
 * Live list of annotations in a stage + currently selected id. Mirror of
 * useSceneObjects.
 */
export function useAnnotations(
  registry: AnnotationRegistry | null,
  stageId: string,
): { items: Annotation[]; selectedId: string | null } {
  const [items, setItems] = useState<Annotation[]>(() =>
    registry ? registry.listByStage(stageId) : [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    registry?.getSelectedId() ?? null,
  );

  useEffect(() => {
    if (!registry) {
      setItems([]);
      setSelectedId(null);
      return;
    }
    const sync = () => setItems(registry.listByStage(stageId));
    sync();
    setSelectedId(registry.getSelectedId());
    const offs = [
      registry.bus.on('added', sync),
      registry.bus.on('removed', sync),
      registry.bus.on('changed', sync),
      registry.bus.on('cleared', sync),
      registry.bus.on('selected', (e) => setSelectedId(e.id)),
    ];
    return () => offs.forEach((off) => off());
  }, [registry, stageId]);

  return { items, selectedId };
}

/**
 * Per-id subscription — bumps a version counter when the annotation mutates.
 * Components that read mutable fields (label, value, visible) should call
 * this so they re-render in-place without trigggering parent re-renders.
 */
export function useAnnotation(
  registry: AnnotationRegistry | null,
  id: string,
): number {
  const [version, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!registry) return;
    const off = registry.bus.on('changed', (e) => {
      if (e.id === id) bump();
    });
    return off;
  }, [registry, id]);
  return version;
}
