import { useEffect, useRef } from 'react';
import { SceneManager } from '../core/SceneManager';
import { ViewerResizeObserver } from '../core/ResizeObserver';
import type { ViewerOptions } from '../core/types';
import styles from './Viewport.module.css';

interface ViewportProps {
  onReady?: (manager: SceneManager) => void;
  options?: Omit<ViewerOptions, 'canvas'>;
}

/**
 * Mounts a SceneManager onto a single canvas inside a ResizeObserver-driven
 * container. The lifetime of the SceneManager spans the component lifetime —
 * effect deps are intentionally empty.
 */
export function Viewport({ onReady, options }: ViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const manager = new SceneManager({ canvas, ...options });

    const ro = new ViewerResizeObserver(container, (w, h) =>
      manager.resize(w, h),
    );

    onReady?.(manager);
    manager.bus.emit('ready', undefined);

    return () => {
      ro.dispose();
      manager.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={containerRef} className={styles.container}>
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
