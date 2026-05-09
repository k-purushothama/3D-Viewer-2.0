import { useUIStore } from '@/store';
import { SidebarRail } from './SidebarRail';
import { SidebarPanel } from './SidebarPanel';
import styles from './Sidebar.module.css';

export function Sidebar() {
  const collapsed = useUIStore((s) => s.sidebarCollapsed);

  return (
    <aside
      className={styles.sidebar}
      data-collapsed={collapsed || undefined}
      aria-label="Sidebar"
    >
      <SidebarRail />
      <div
        className={styles.panelWrap}
        aria-hidden={collapsed}
      >
        <SidebarPanel />
      </div>
    </aside>
  );
}
