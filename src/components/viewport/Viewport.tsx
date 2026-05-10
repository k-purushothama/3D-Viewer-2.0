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
import { ViewportPlaceholder } from './ViewportPlaceholder';
import { BooleanToolPanel } from './BooleanToolPanel';
import { CutToolPanel } from './CutToolPanel';
import { MirrorToolPanel } from './MirrorToolPanel';
import { SectionToolPanel } from './SectionToolPanel';
import { TransformReadoutPanel } from './TransformReadoutPanel';
import { StageAnimationBar } from './StageAnimationBar';
import styles from './Viewport.module.css';

// Map AnatomicalViewPicker labels onto the engine's NamedView vocabulary.
const ANATOMICAL_TO_NAMED: Record<
  AnatomicalView,
  'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'
> = {
  anterior: 'front',
  posterior: 'back',
  left: 'left',
  right: 'right',
  superior: 'top',
  inferior: 'bottom',
};

export function Viewport() {
  const { registry, manager, loadFiles, activeToolId } = useViewer();
  const layout = useUIStore((s) => s.viewportLayout);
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

      {activeToolId === 'boolean' && <BooleanToolPanel />}
      {activeToolId === 'cut' && <CutToolPanel />}
      {activeToolId === 'mirror' && <MirrorToolPanel />}
      {activeToolId === 'section' && <SectionToolPanel />}
      {activeToolId === 'transform' && <TransformReadoutPanel />}

      <div className={styles.bottomCenter}>
        <StageAnimationBar />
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
