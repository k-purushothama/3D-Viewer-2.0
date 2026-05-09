import { useEffect, useState } from 'react';
import type { ReportRegistry } from '../ReportRegistry';
import type { Report } from '../types';

export function useReports(registry: ReportRegistry | null): Report[] {
  const [items, setItems] = useState<Report[]>(() =>
    registry ? registry.list() : [],
  );
  useEffect(() => {
    if (!registry) {
      setItems([]);
      return;
    }
    const sync = () => setItems(registry.list());
    sync();
    const offs = [
      registry.bus.on('added', sync),
      registry.bus.on('removed', sync),
      registry.bus.on('changed', sync),
      registry.bus.on('cleared', sync),
    ];
    return () => offs.forEach((off) => off());
  }, [registry]);
  return items;
}
