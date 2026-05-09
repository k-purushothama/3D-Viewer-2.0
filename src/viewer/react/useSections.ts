import { useEffect, useState } from 'react';
import type { SectionRegistry } from '../sections/SectionRegistry';
import type { Section } from '../sections/Section';

export function useSections(
  registry: SectionRegistry | null,
  stageId: string,
): Section[] {
  const [items, setItems] = useState<Section[]>(() =>
    registry ? registry.listByStage(stageId) : [],
  );
  useEffect(() => {
    if (!registry) {
      setItems([]);
      return;
    }
    const sync = () => setItems(registry.listByStage(stageId));
    sync();
    const offs = [
      registry.bus.on('added', sync),
      registry.bus.on('removed', sync),
      registry.bus.on('changed', sync),
      registry.bus.on('cleared', sync),
    ];
    return () => offs.forEach((off) => off());
  }, [registry, stageId]);
  return items;
}
