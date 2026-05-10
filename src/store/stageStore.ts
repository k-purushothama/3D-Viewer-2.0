import { create } from 'zustand';

export interface StageMeta {
  id: string;
  label: string;
  /** Built-in stages (preOp/postOp) cannot be deleted from the UI. */
  protected: boolean;
  /** Number of objects configured to appear in this stage. */
  memberCount: number;
}

interface StageStoreState {
  /** Display order. */
  ids: string[];
  /** Lookup by id. */
  byId: Record<string, StageMeta>;
  activeId: string;

  /** Replace state from the engine. */
  sync: (snapshot: { ids: string[]; byId: Record<string, StageMeta>; activeId: string }) => void;
}

export const useStageStore = create<StageStoreState>((set) => ({
  ids: ['preOp', 'postOp'],
  byId: {
    preOp: { id: 'preOp', label: 'Pre-Op', protected: true, memberCount: 0 },
    postOp: { id: 'postOp', label: 'Post-Op', protected: true, memberCount: 0 },
  },
  activeId: 'preOp',

  sync: (snapshot) =>
    set({
      ids: snapshot.ids,
      byId: snapshot.byId,
      activeId: snapshot.activeId,
    }),
}));
