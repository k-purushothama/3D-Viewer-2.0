import { useEffect, useState } from 'react';
import type { SceneObjectSelection } from '../selection/SceneObjectSelection';

export function useSelectedObjectId(
  selection: SceneObjectSelection | null,
): string | null {
  const [id, setId] = useState<string | null>(() =>
    selection?.getId() ?? null,
  );
  useEffect(() => {
    if (!selection) {
      setId(null);
      return;
    }
    setId(selection.getId());
    const off = selection.bus.on('changed', (e) => setId(e.id));
    return off;
  }, [selection]);
  return id;
}
