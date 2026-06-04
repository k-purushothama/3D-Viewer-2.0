import { create } from 'zustand';

interface SelectionState {
  /** Primary (last-picked) selected SceneObject id, or null. Mirrored from the engine. */
  selectedObjectId: string | null;
  /** Full selection set, in pick order. Mirrored from the engine. */
  selectedObjectIds: string[];
  set: (id: string | null, ids?: string[]) => void;
}

/**
 * UI-side mirror of the engine's SceneObjectSelection. The engine is the
 * source of truth; ViewerProvider listens for change events and writes them
 * here so any sidebar component can read the active selection without
 * subscribing to the engine bus directly.
 */
export const useSelectionStore = create<SelectionState>((set) => ({
  selectedObjectId: null,
  selectedObjectIds: [],
  set: (id, ids) =>
    set({ selectedObjectId: id, selectedObjectIds: ids ?? (id ? [id] : []) }),
}));
