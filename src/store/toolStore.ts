import { create } from 'zustand';
import type { ToolId } from '@/viewer';

interface ToolState {
  activeId: ToolId;
  set: (id: ToolId) => void;
  toggle: (id: ToolId) => void;
}

/**
 * UI-side mirror of the active tool. The actual Tool instances live in the
 * viewer engine; this store is only the source of truth for what the toolbar
 * highlights. ViewerProvider syncs activeId → ToolManager.setActive(...).
 */
export const useToolStore = create<ToolState>((set, get) => ({
  activeId: 'none',
  set: (id) => set({ activeId: id }),
  toggle: (id) =>
    set({ activeId: get().activeId === id ? 'none' : id }),
}));
