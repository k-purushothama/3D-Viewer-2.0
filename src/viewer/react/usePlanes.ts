import { useEffect, useState } from 'react';
import type { PlaneRegistry } from '../geometry/PlaneRegistry';
import type { Plane } from '../geometry/Plane';

export function usePlanes(
  registry: PlaneRegistry | null,
  stageId: string,
): { items: Plane[]; selectedId: string | null } {
  const [items, setItems] = useState<Plane[]>(() =>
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
