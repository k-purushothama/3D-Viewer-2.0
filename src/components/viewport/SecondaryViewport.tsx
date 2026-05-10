import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { TrackballControls } from 'three/examples/jsm/controls/TrackballControls.js';
import { useViewer } from '@/app/ViewerProvider';
import { ViewerResizeObserver } from '@/viewer/core/ResizeObserver';
import styles from './SecondaryViewport.module.css';

/**
 * Independent secondary 3D viewport that shares the SceneManager's scene but
 * renders it with its own WebGLRenderer + perspective camera + TrackballControls.
 * Useful for side-by-side comparison; rotation is independent from the main
 * viewport.
 *
 * Limitations (v1):
 *   - HTML labels (CSS2D) only appear in the main viewport.
 *   - Render-on-demand isn't shared — this view animates continuously while
 *     mounted. Acceptable for a surgical-planning compare panel; we can move
 *     to a "render when something changed" model later.
 */
export function SecondaryViewport() {
  const { manager } = useViewer();
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !manager) return;

    const canvas = document.createElement('canvas');
    canvas.style.cssText =
      'display:block;width:100%;height:100%;outline:none;touch-action:none;';
    container.appendChild(canvas);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    renderer.setPixelRatio(window.devicePixelRatio);

    // Frame the active stage from the front by default.
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
    const box = manager.stages.getActiveBoundingBox();
    let center = new THREE.Vector3();
    let dist = 200;
    if (!box.isEmpty()) {
      box.getCenter(center);
      dist = box.getSize(new THREE.Vector3()).length() * 1.5;
    }
    camera.position.set(center.x, center.y, center.z + dist);
    camera.lookAt(center);

    const controls = new TrackballControls(camera, canvas);
    controls.target.copy(center);
    controls.rotateSpeed = 4.0;
    controls.zoomSpeed = 1.4;
    controls.panSpeed = 0.8;
    controls.staticMoving = false;
    controls.dynamicDampingFactor = 0.18;

    const resize = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ViewerResizeObserver(container, resize);

    let raf = 0;
    let mounted = true;
    const tick = () => {
      if (!mounted) return;
      controls.update();
      renderer.render(manager.scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      mounted = false;
      cancelAnimationFrame(raf);
      ro.dispose();
      controls.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [manager]);

  return (
    <div
      ref={containerRef}
      className={styles.mount}
      aria-label="Secondary 3D viewport"
    />
  );
}
