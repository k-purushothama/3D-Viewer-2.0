import { useEffect, useRef } from 'react';
import { useViewer } from '@/app/ViewerProvider';
import { ViewerResizeObserver } from '@/viewer/core/ResizeObserver';
import styles from './ViewerCanvasMount.module.css';

/**
 * Adopts the provider-owned canvas + CSS2D overlay into the viewport region
 * and wires a ResizeObserver to drive the engine's resize calls. The provider
 * creates the canvas detached so React state updates don't tear it down —
 * only the provider's unmount disposes it.
 */
export function ViewerCanvasMount() {
  const { canvasEl, manager } = useViewer();
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.appendChild(canvasEl);
    return () => {
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
  }, [canvasEl]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !manager) return;
    // Append the CSS2D overlay AFTER the canvas so labels stack on top.
    container.appendChild(manager.cssDomElement);
    const ro = new ViewerResizeObserver(container, (w, h) =>
      manager.resize(w, h),
    );
    return () => {
      ro.dispose();
      if (manager.cssDomElement.parentNode === container) {
        container.removeChild(manager.cssDomElement);
      }
    };
  }, [manager]);

  return <div ref={containerRef} className={styles.mount} aria-hidden="true" />;
}
