import {
  Axis3d,
  Box,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileImage,
  MessageCircle,
  Ruler,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Tooltip } from '@/components/ui/Tooltip';
import { useUIStore, toast } from '@/store';
import type { Tab } from '@/store';
import styles from './SidebarRail.module.css';

interface TabDef {
  id: Tab;
  label: string;
  Icon: LucideIcon;
}

const TABS: TabDef[] = [
  { id: 'objects', label: 'Objects', Icon: Box },
  { id: 'measurements', label: 'Measurements', Icon: Ruler },
  { id: 'geometry', label: 'Geometry', Icon: Axis3d },
  { id: 'caseInfo', label: 'Case Info', Icon: ClipboardList },
  { id: 'reports', label: 'Reports', Icon: FileImage },
];

export function SidebarRail() {
  const activeTab = useUIStore((s) => s.activeTab);
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);

  return (
    <nav className={styles.rail} aria-label="Sidebar navigation">
      <div className={styles.tabs}>
        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <Tooltip key={id} content={label} side="right">
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={label}
                data-active={isActive || undefined}
                onClick={() => setActiveTab(id)}
                className={styles.tab}
              >
                <Icon size={18} strokeWidth={1.75} />
              </button>
            </Tooltip>
          );
        })}

        {/* Chat sits at the bottom of the tabs group, just under Reports.
            It's not a tab — clicking it surfaces a placeholder toast since
            the chat panel will be wired up by the client's own module. */}
        <Tooltip content="Chat" side="right">
          <button
            type="button"
            aria-label="Chat"
            onClick={() =>
              toast.info(
                'Chat panel coming soon — your team can connect here.',
              )
            }
            className={styles.tab}
          >
            <MessageCircle size={18} strokeWidth={1.75} />
          </button>
        </Tooltip>
      </div>

      <Tooltip
        content={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        side="right"
      >
        <button
          type="button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          onClick={toggleSidebar}
          className={styles.collapseBtn}
        >
          {collapsed ? (
            <ChevronRight size={16} strokeWidth={2} />
          ) : (
            <ChevronLeft size={16} strokeWidth={2} />
          )}
        </button>
      </Tooltip>
    </nav>
  );
}
