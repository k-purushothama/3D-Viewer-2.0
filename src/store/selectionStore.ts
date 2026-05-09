import { create } from 'zustand';

interface SelectionState {
  /** Currently selected SceneObject id, or null. Mirrored from the engine. */
  selectedObjectId: string | null;
  set: (id: string | null) => void;
}

/**
 * UI-side mirror of the engine's SceneObjectSelection. The engine is the
 * source of truth; ViewerProvider listens for change events and writes them
 * here so any sidebar component can read the active selection without
 * subscribing to the engine bus directly.
 */
export const useSelectionStore = create<SelectionState>((set) => ({
  selectedObjectId: null,
  set: (id) => set({ selectedObjectId: id }),
}));
