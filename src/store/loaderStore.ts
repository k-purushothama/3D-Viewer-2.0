import { create } from 'zustand';

/**
 * Global "we're busy" overlay state. Multiple long-running tasks (file
 * import, plan load, future export) all share this single overlay so the
 * viewport stays clean while one is in flight.
 *
 * Usage pattern:
 *   const handle = useLoaderStore.getState().begin({ title: 'Loading…' });
 *   try {
 *     handle.update({ detail: 'Parsing geometry', progress: 0.3 });
 *     // ... work ...
 *   } finally {
 *     handle.end();
 *   }
 */

export interface LoaderState {
  active: boolean;
  title: string;
  detail: string | null;
  /** 0..1 — when null, the spinner shows but no progress bar. */
  progress: number | null;
}

export interface LoaderHandle {
  update: (patch: Partial<Pick<LoaderState, 'title' | 'detail' | 'progress'>>) => void;
  end: () => void;
}

interface LoaderStore extends LoaderState {
  /** Open the overlay with initial copy. Returns a handle for live updates. */
  begin: (init: Partial<Pick<LoaderState, 'title' | 'detail' | 'progress'>>) => LoaderHandle;
}

export const useLoaderStore = create<LoaderStore>((set) => {
  let activeToken: symbol | null = null;
  return {
    active: false,
    title: '',
    detail: null,
    progress: null,

    begin: (init) => {
      const token = Symbol('loader');
      activeToken = token;
      set({
        active: true,
        title: init.title ?? 'Working…',
        detail: init.detail ?? null,
        progress: init.progress ?? null,
      });
      return {
        update: (patch) => {
          // Only the most-recent caller is allowed to mutate — stops a
          // late-resolving prior task from overwriting a fresh one.
          if (activeToken !== token) return;
          set((s) => ({
            title: patch.title ?? s.title,
            detail: patch.detail !== undefined ? patch.detail : s.detail,
            progress: patch.progress !== undefined ? patch.progress : s.progress,
          }));
        },
        end: () => {
          if (activeToken !== token) return;
          activeToken = null;
          set({
            active: false,
            title: '',
            detail: null,
            progress: null,
          });
        },
      };
    },
  };
});
