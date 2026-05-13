import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type Tab =
  | 'objects'
  | 'measurements'
  | 'geometry'
  | 'caseInfo'
  | 'reports';
/** Stage ids are now opaque strings — built-in `preOp`/`postOp` are still
 * the defaults, but users can create more. */
export type Stage = string;
export type Theme = 'light' | 'dark';
export type ViewportLayout = '1x3D' | '2x3D';

export interface UIState {
  sidebarCollapsed: boolean;
  activeTab: Tab;
  activeStage: Stage;
  theme: Theme;
  viewportLayout: ViewportLayout;
  /** Screen-space grid HUD shown over the viewport. Updates its scale as
   *  the user zooms in/out. */
  showGrid: boolean;

  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setActiveTab: (tab: Tab) => void;
  setActiveStage: (stage: Stage) => void;
  setTheme: (theme: Theme) => void;
  setViewportLayout: (layout: ViewportLayout) => void;
  toggleGrid: () => void;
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
      viewportLayout: '1x3D',
      showGrid: false,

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

      setViewportLayout: (layout) => set({ viewportLayout: layout }),

      toggleGrid: () => set({ showGrid: !get().showGrid }),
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
