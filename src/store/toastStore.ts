import { create } from 'zustand';
import { nanoid } from 'nanoid';

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
  /** Auto-dismiss timestamp (ms epoch). 0 = sticky. */
  expiresAt: number;
}

interface ToastState {
  toasts: ToastItem[];
  push: (input: {
    kind: ToastKind;
    message: string;
    /** Milliseconds. Default 4000. Pass 0 for sticky. */
    durationMs?: number;
  }) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const DEFAULT_DURATION = 4000;
const MAX_VISIBLE = 4;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: ({ kind, message, durationMs = DEFAULT_DURATION }) => {
    const id = nanoid(8);
    const expiresAt =
      durationMs > 0 ? Date.now() + durationMs : 0;
    set((state) => {
      const next = [...state.toasts, { id, kind, message, expiresAt }];
      // Keep the newest MAX_VISIBLE; older toasts drop off.
      while (next.length > MAX_VISIBLE) next.shift();
      return { toasts: next };
    });
    return id;
  },
  dismiss: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

/**
 * Helper for non-React callers (engine, services). Each method returns the
 * toast id so the caller can dismiss manually if needed.
 */
export const toast = {
  info: (message: string, durationMs?: number): string =>
    useToastStore.getState().push({ kind: 'info', message, durationMs }),
  success: (message: string, durationMs?: number): string =>
    useToastStore.getState().push({ kind: 'success', message, durationMs }),
  warning: (message: string, durationMs?: number): string =>
    useToastStore.getState().push({ kind: 'warning', message, durationMs }),
  error: (message: string, durationMs?: number): string =>
    useToastStore.getState().push({ kind: 'error', message, durationMs }),
  dismiss: (id: string): void => useToastStore.getState().dismiss(id),
};
