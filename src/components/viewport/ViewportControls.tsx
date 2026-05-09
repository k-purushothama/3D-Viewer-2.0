import { Box, Maximize2, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import { IconButton } from '@/components/ui/IconButton';
import { useViewer } from '@/app/ViewerProvider';
import styles from './ViewportControls.module.css';

export function ViewportControls() {
  const { manager, cameraMode, setCameraMode } = useViewer();
  const isPerspective = cameraMode === 'perspective';

  const togglePerspective = useCallback(() => {
    setCameraMode(isPerspective ? 'orthographic' : 'perspective');
  }, [isPerspective, setCameraMode]);

  const zoomIn = useCallback(() => manager?.zoomIn(), [manager]);
  const zoomOut = useCallback(() => manager?.zoomOut(), [manager]);
  const fitToView = useCallback(() => {
    manager?.fitToActiveStage('front', 1.4);
  }, [manager]);

  const fullscreen = useCallback(() => {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  }, []);

  return (
    <div className={styles.cluster} role="toolbar" aria-label="View controls">
      <Tooltip
        content={isPerspective ? 'Switch to orthographic' : 'Switch to perspective'}
        side="bottom"
      >
        <IconButton
          size="sm"
          variant={isPerspective ? 'soft' : 'ghost'}
          active={isPerspective}
          onClick={togglePerspective}
          label="Toggle perspective"
        >
          <Box size={14} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>

      <Tooltip content="Zoom in" side="bottom">
        <IconButton size="sm" label="Zoom in" onClick={zoomIn}>
          <ZoomIn size={14} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>

      <Tooltip content="Zoom out" side="bottom">
        <IconButton size="sm" label="Zoom out" onClick={zoomOut}>
          <ZoomOut size={14} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>

      <Tooltip content="Fit to view" side="bottom">
        <IconButton size="sm" label="Fit to view" onClick={fitToView}>
          <Maximize size={14} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>

      <Tooltip content="Fullscreen" side="bottom">
        <IconButton size="sm" label="Fullscreen" onClick={fullscreen}>
          <Maximize2 size={14} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>
    </div>
  );
}
