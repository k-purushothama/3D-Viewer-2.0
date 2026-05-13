import { useCallback, useEffect, useState } from 'react';
import { useViewer } from '@/app/ViewerProvider';
import { useUIStore } from '@/store';
import type { SceneObjectRegistry } from '@/viewer';
import { ViewerCanvasMount } from './ViewerCanvasMount';
import { SecondaryViewport } from './SecondaryViewport';
import { ViewportTopLeft } from './ViewportTopLeft';
import { ViewportControls } from './ViewportControls';
import { StageToggle } from './StageToggle';
import {
  AnatomicalViewPicker,
  type AnatomicalView,
} from './AnatomicalViewPicker';
import { AnatomicalDebugOverlay } from './AnatomicalDebugOverlay';
import { ViewportPlaceholder } from './ViewportPlaceholder';
import { GridOverlay } from './GridOverlay';
import { BooleanToolPanel } from './BooleanToolPanel';
import { CutToolPanel } from './CutToolPanel';
import { MirrorToolPanel } from './MirrorToolPanel';
import { SectionToolPanel } from './SectionToolPanel';
import { TransformReadoutPanel } from './TransformReadoutPanel';
import { StageAnimationBar } from './StageAnimationBar';
import { ApproveRejectBar } from './ApproveRejectBar';
import styles from './Viewport.module.css';

// Map AnatomicalViewPicker buttons onto the engine's NamedView vocabulary.
//
// This mapping reflects the orientation of the user's STL set, where:
//   - patient SUPERIOR axis aligns with world +Z
//   - patient ANTERIOR axis aligns with world -Y
//   - patient LEFT-RIGHT axis aligns with world X (patient's left = +X)
//
// As a result the picker buttons resolve to:
//   A (Anterior view)  → camera at -Y, sees the -Y face        → 'bottom'
//   P (Posterior view) → camera at +Y, sees the +Y face        → 'top'
//   L (Left view)      → camera at +X, sees the +X face        → 'right'
//   R (Right view)     → camera at -X, sees the -X face        → 'left'
//   S (Superior view)  → camera at +Z, sees the +Z face        → 'front'
//   I (Inferior view)  → camera at -Z, sees the -Z face        → 'back'
const ANATOMICAL_TO_NAMED: Record<
  AnatomicalView,
  'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'
> = {
  anterior: 'bottom',
  posterior: 'top',
  left: 'right',
  right: 'left',
  superior: 'front',
  inferior: 'back',
};

export function Viewport() {
  const { registry, manager, loadFiles, activeToolId } = useViewer();
  const layout = useUIStore((s) => s.viewportLayout);
  const showGrid = useUIStore((s) => s.showGrid);
  const isSplit = layout === '2x3D';

  const onPickAnatomicalView = useCallback(
    (view: AnatomicalView) => {
      if (!manager) return;
      manager.fitToActiveStage(ANATOMICAL_TO_NAMED[view], 1.4);
    },
    [manager],
  );

  const [dragActive, setDragActive] = useState(false);
  // Show the "load 3D models" placeholder ONLY when no objects exist
  // anywhere in the world. It used to depend on the active stage, which
  // flashed the placeholder when switching to an empty stage.
  const totalObjects = useTotalObjects(registry);
  const isEmpty = totalObjects === 0;

  const onDragOver = useCallback((e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    setDragActive(true);
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDragActive(false);
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragActive(false);
      const files = e.dataTransfer.files;
      if (files && files.length > 0) loadFiles(files);
    },
    [loadFiles],
  );

  return (
    <div
      className={styles.viewport}
      role="region"
      aria-label="3D Viewport"
      data-drag-active={dragActive || undefined}
      data-layout={layout}
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className={styles.canvasRow}>
        <div className={styles.primaryPane}>
          <ViewerCanvasMount />
        </div>
        {isSplit && (
          <>
            <div className={styles.splitDivider} aria-hidden />
            <SecondaryViewport />
          </>
        )}
      </div>

      {isEmpty && <ViewportPlaceholder />}

      {showGrid && <GridOverlay />}

      <ViewportTopLeft />

      <div className={styles.topCenter}>
        <StageToggle />
      </div>

      <div className={styles.topRight}>
        <ViewportControls />
      </div>

      <div className={styles.bottomRight}>
        <AnatomicalViewPicker onPick={onPickAnatomicalView} />
      </div>
      <AnatomicalDebugOverlay />

      {activeToolId === 'boolean' && <BooleanToolPanel />}
      {activeToolId === 'cut' && <CutToolPanel />}
      {activeToolId === 'mirror' && <MirrorToolPanel />}
      {activeToolId === 'section' && <SectionToolPanel />}
      {activeToolId === 'transform' && <TransformReadoutPanel />}

      <div className={styles.bottomCenter}>
        <StageAnimationBar />
        <ApproveRejectBar />
      </div>

      {dragActive && (
        <div className={styles.dropOverlay} aria-hidden="true">
          <div className={styles.dropPanel}>Drop files to import</div>
        </div>
      )}
    </div>
  );
}

function useTotalObjects(registry: SceneObjectRegistry | null): number {
  const [count, setCount] = useState<number>(() =>
    registry ? registry.list().length : 0,
  );
  useEffect(() => {
    if (!registry) {
      setCount(0);
      return;
    }
    const sync = () => setCount(registry.list().length);
    sync();
    const offs = [
      registry.bus.on('added', sync),
      registry.bus.on('removed', sync),
      registry.bus.on('cleared', sync),
    ];
    return () => offs.forEach((off) => off());
  }, [registry]);
  return count;
}
