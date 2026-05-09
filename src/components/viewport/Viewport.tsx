import { useCallback, useEffect, useState } from 'react';
import { useViewer } from '@/app/ViewerProvider';
import { useUIStore } from '@/store';
import type { SceneObject, SceneObjectRegistry } from '@/viewer';
import { ViewerCanvasMount } from './ViewerCanvasMount';
import { ViewportTopLeft } from './ViewportTopLeft';
import { ViewportControls } from './ViewportControls';
import { StageToggle } from './StageToggle';
import { HotkeyHint } from './HotkeyHint';
import { OrientationGizmo } from './OrientationGizmo';
import { ViewportPlaceholder } from './ViewportPlaceholder';
import { BooleanToolPanel } from './BooleanToolPanel';
import { CutToolPanel } from './CutToolPanel';
import { MirrorToolPanel } from './MirrorToolPanel';
import { SectionToolPanel } from './SectionToolPanel';
import styles from './Viewport.module.css';

export function Viewport() {
  const { registry, loadFiles, activeToolId } = useViewer();
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage === 'preOp' ? 'preOp' : 'postOp';

  const [dragActive, setDragActive] = useState(false);
  const objects = useObjectsInStage(registry, stageId);
  const isEmpty = objects.length === 0;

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
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <ViewerCanvasMount />

      {isEmpty && <ViewportPlaceholder />}

      <ViewportTopLeft />

      <div className={styles.topRight}>
        <ViewportControls />
        <StageToggle />
      </div>

      <HotkeyHint />
      <OrientationGizmo />

      {activeToolId === 'boolean' && <BooleanToolPanel />}
      {activeToolId === 'cut' && <CutToolPanel />}
      {activeToolId === 'mirror' && <MirrorToolPanel />}
      {activeToolId === 'section' && <SectionToolPanel />}

      {dragActive && (
        <div className={styles.dropOverlay} aria-hidden="true">
          <div className={styles.dropPanel}>Drop files to import</div>
        </div>
      )}
    </div>
  );
}

function useObjectsInStage(
  registry: SceneObjectRegistry | null,
  stageId: string,
): SceneObject[] {
  const [objects, setObjects] = useState<SceneObject[]>(() =>
    registry ? registry.listByStage(stageId) : [],
  );
  useEffect(() => {
    if (!registry) {
      setObjects([]);
      return;
    }
    const sync = () => setObjects(registry.listByStage(stageId));
    sync();
    const offs = [
      registry.bus.on('added', sync),
      registry.bus.on('removed', sync),
      registry.bus.on('cleared', sync),
    ];
    return () => offs.forEach((off) => off());
  }, [registry, stageId]);
  return objects;
}
