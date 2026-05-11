import { useEffect } from 'react';
import { useUIStore } from '@/store';
import { Header } from '@/components/header/Header';
import { Sidebar } from '@/components/sidebar/Sidebar';
import { Toolbar } from '@/components/toolbar/Toolbar';
import { Viewport } from '@/components/viewport/Viewport';
import { StatusBar } from '@/components/viewport/StatusBar';
import { ToastContainer } from '@/components/ui/Toast';
import { LoaderOverlay } from '@/components/ui/LoaderOverlay';
import { ViewerProvider } from './ViewerProvider';
import { ReportsProvider } from './ReportsProvider';
import styles from './AppShell.module.css';

export function AppShell() {
  const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed);

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--sidebar-current-w',
      sidebarCollapsed ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)',
    );
  }, [sidebarCollapsed]);

  return (
    <ViewerProvider>
      <ReportsProvider>
        <div className={styles.shell}>
          <Header />
          <div className={styles.body}>
            <Sidebar />
            <Toolbar />
            <main className={styles.main}>
              <Viewport />
              <StatusBar />
            </main>
          </div>
        </div>
        <ToastContainer />
        <LoaderOverlay />
      </ReportsProvider>
    </ViewerProvider>
  );
}
