import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type Tab =
  | 'objects'
  | 'measurements'
  | 'geometry'
  | 'caseInfo'
  | 'reports';
export type Stage = 'preOp' | 'postOp';
export type Theme = 'light' | 'dark';

export interface UIState {
  sidebarCollapsed: boolean;
  activeTab: Tab;
  activeStage: Stage;
  theme: Theme;

  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setActiveTab: (tab: Tab) => void;
  setActiveStage: (stage: Stage) => void;
  setTheme: (theme: Theme) => void;
}

const applyTheme = (theme: Theme) => {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
};

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      sidebarCollapsed: false,
      activeTab: 'objects',
      activeStage: 'preOp',
      theme: 'dark',

      toggleSidebar: () =>
        set({ sidebarCollapsed: !get().sidebarCollapsed }),

      setSidebarCollapsed: (collapsed) =>
        set({ sidebarCollapsed: collapsed }),

      setActiveTab: (tab) =>
        set({ activeTab: tab, sidebarCollapsed: false }),

      setActiveStage: (stage) => set({ activeStage: stage }),

      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
    }),
    {
      name: '3ds-ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        theme: s.theme,
        sidebarCollapsed: s.sidebarCollapsed,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.theme) applyTheme(state.theme);
      },
    },
  ),
);
