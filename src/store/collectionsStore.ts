import { create } from 'zustand';
import { nanoid } from 'nanoid';

export interface Collection {
  id: string;
  name: string;
  stageId: string;
  /** Order within stage; lower first. */
  order: number;
  /** Set false to batch-hide all objects in this collection (state only — the
   * UI/registry applies it to objects). */
  visible: boolean;
}

interface CollectionsState {
  collections: Collection[];

  /** Returns existing default collection for a stage or creates one. */
  ensureDefault: (stageId: string) => Collection;

  listByStage: (stageId: string) => Collection[];
  get: (id: string) => Collection | undefined;

  create: (stageId: string, name?: string) => Collection;
  rename: (id: string, name: string) => void;
  setVisible: (id: string, visible: boolean) => void;
  remove: (id: string) => void;
  /** Wipe and replace — used by load-planning to seed from a saved JSON. */
  replaceAll: (next: Collection[]) => void;
}

const DEFAULT_NAME = 'Default';

export const useCollectionsStore = create<CollectionsState>((set, get) => ({
  collections: [],

  ensureDefault: (stageId) => {
    const existing = get().collections.find(
      (c) => c.stageId === stageId && c.name === DEFAULT_NAME,
    );
    if (existing) return existing;
    const created: Collection = {
      id: `default-${stageId}`,
      name: DEFAULT_NAME,
      stageId,
      order: 0,
      visible: true,
    };
    set((s) => ({ collections: [...s.collections, created] }));
    return created;
  },

  listByStage: (stageId) =>
    get()
      .collections.filter((c) => c.stageId === stageId)
      .slice()
      .sort((a, b) => a.order - b.order),

  get: (id) => get().collections.find((c) => c.id === id),

  create: (stageId, name) => {
    const stageCollections = get().collections.filter(
      (c) => c.stageId === stageId,
    );
    const order =
      stageCollections.reduce((max, c) => Math.max(max, c.order), -1) + 1;
    const baseName = name?.trim() || `Collection ${order + 1}`;
    const created: Collection = {
      id: nanoid(8),
      name: baseName,
      stageId,
      order,
      visible: true,
    };
    set((s) => ({ collections: [...s.collections, created] }));
    return created;
  },

  rename: (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      collections: s.collections.map((c) =>
        c.id === id ? { ...c, name: trimmed } : c,
      ),
    }));
  },

  setVisible: (id, visible) => {
    set((s) => ({
      collections: s.collections.map((c) =>
        c.id === id ? { ...c, visible } : c,
      ),
    }));
  },

  remove: (id) => {
    set((s) => ({ collections: s.collections.filter((c) => c.id !== id) }));
  },

  replaceAll: (next) => {
    set({ collections: next.map((c) => ({ ...c })) });
  },
}));
