import { useUIStore } from '@/store';
import { ObjectsTab } from './tabs/ObjectsTab';
import { MeasurementsTab } from './tabs/MeasurementsTab';
import { GeometryTab } from './tabs/GeometryTab';
import { CaseInfoTab } from './tabs/CaseInfoTab';
import { ReportsTab } from './tabs/ReportsTab';
import styles from './SidebarPanel.module.css';

const TITLES = {
  objects: 'Objects',
  measurements: 'Measurements',
  geometry: 'Geometry',
  caseInfo: 'Case Info',
  reports: 'Reports',
} as const;

export function SidebarPanel() {
  const activeTab = useUIStore((s) => s.activeTab);

  return (
    <section className={styles.panel} aria-label={TITLES[activeTab]}>
      <header className={styles.header}>
        <h2 className={styles.title}>{TITLES[activeTab]}</h2>
      </header>

      <div className={styles.scroll}>
        {activeTab === 'objects' && <ObjectsTab />}
        {activeTab === 'measurements' && <MeasurementsTab />}
        {activeTab === 'geometry' && <GeometryTab />}
        {activeTab === 'caseInfo' && <CaseInfoTab />}
        {activeTab === 'reports' && <ReportsTab />}
      </div>
    </section>
  );
}
