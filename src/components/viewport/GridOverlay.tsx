import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useViewer } from '@/app/ViewerProvider';
import styles from './GridOverlay.module.css';

/**
 * Screen-space measurement grid drawn over the WebGL canvas. The grid lives
 * in CSS-pixel space (it does NOT rotate with the camera) and updates its
 * tick spacing as the user zooms in or out, so a fixed pixel cell always
 * represents a "nice" world-space distance — 1 mm, 5 mm, 1 cm, 5 cm, etc.
 *
 * World units are assumed to be millimetres (the STL convention used by the
 * loaders here). Labels are shown in centimetres for readability — clinicians
 * think in cm at planning distances, mm at micro-detail.
 */
export function GridOverlay() {
  const { manager } = useViewer();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [step, setStep] = useState<{ mmPerCell: number; pxPerCell: number }>({
    mmPerCell: 10,
    pxPerCell: 50,
  });

  useEffect(() => {
    if (!manager) return;
    const overlay = canvasRef.current;
    if (!overlay) return;

    const draw = (): void => {
      const renderer = manager.renderer;
      const sizeV = new THREE.Vector2();
      renderer.getSize(sizeV);
      const widthCss = sizeV.x;
      const heightCss = sizeV.y;
      if (widthCss === 0 || heightCss === 0) return;

      const dpr = window.devicePixelRatio || 1;
      overlay.width = Math.round(widthCss * dpr);
      overlay.height = Math.round(heightCss * dpr);
      overlay.style.width = `${widthCss}px`;
      overlay.style.height = `${heightCss}px`;

      const ctx = overlay.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, widthCss, heightCss);

      const mmPerPx = mmPerPixel(manager.camera, heightCss);
      const { major, minor } = pickGridStep(mmPerPx);
      const pxPerMajor = major / mmPerPx;
      const pxPerMinor = minor / mmPerPx;
      setStep({ mmPerCell: major, pxPerCell: pxPerMajor });

      // Read theme tokens at draw time so dark/light themes get distinct
      // grid colors. Falling back if CSS vars are missing.
      const css = getComputedStyle(document.documentElement);
      const minorColor =
        css.getPropertyValue('--grid-line-minor').trim() ||
        'rgba(128, 138, 152, 0.18)';
      const majorColor =
        css.getPropertyValue('--grid-line-major').trim() ||
        'rgba(128, 138, 152, 0.42)';
      const axisColor =
        css.getPropertyValue('--grid-axis').trim() ||
        'rgba(243, 112, 33, 0.55)';

      const cx = widthCss / 2;
      const cy = heightCss / 2;

      // Minor grid (thin, faint)
      ctx.lineWidth = 1;
      ctx.strokeStyle = minorColor;
      drawLines(ctx, cx, cy, widthCss, heightCss, pxPerMinor);

      // Major grid (slightly heavier)
      ctx.lineWidth = 1;
      ctx.strokeStyle = majorColor;
      drawLines(ctx, cx, cy, widthCss, heightCss, pxPerMajor);

      // Center cross — orange so user can find the viewport origin quickly.
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = axisColor;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(widthCss, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, heightCss);
      ctx.stroke();
    };

    draw();
    const offs = [
      manager.bus.on('rendered', draw),
      manager.bus.on('cameraChange', draw),
      manager.bus.on('resize', draw),
      manager.bus.on('cameraModeChange', draw),
    ];
    return () => offs.forEach((off) => off());
  }, [manager]);

  const cellLabel =
    step.mmPerCell >= 10
      ? `${(step.mmPerCell / 10).toFixed(step.mmPerCell % 10 === 0 ? 0 : 1)} cm`
      : `${step.mmPerCell.toFixed(step.mmPerCell < 1 ? 1 : 0)} mm`;

  return (
    <div className={styles.root} aria-hidden>
      <canvas ref={canvasRef} className={styles.canvas} />
      <div className={styles.scaleLegend}>
        <span
          className={styles.scaleBar}
          style={{ width: `${step.pxPerCell}px` }}
        />
        <span className={styles.scaleLabel}>{cellLabel} per cell</span>
      </div>
    </div>
  );
}

/**
 * Returns how many world-units (mm) one CSS pixel of the viewport represents
 * along the vertical axis at the current camera framing.
 *
 *   - Orthographic: linear; uses the camera's top/bottom frustum.
 *   - Perspective:  uses the distance from the camera to its controls target
 *     and the vertical field-of-view. Accurate at the focused depth, which
 *     is what the user is "looking at" — distant or near geometry differs.
 */
function mmPerPixel(camera: {
  activeCamera: THREE.Camera;
  controls: { target: THREE.Vector3 };
}, heightCss: number): number {
  const cam = camera.activeCamera;
  if ((cam as THREE.OrthographicCamera).isOrthographicCamera) {
    const ortho = cam as THREE.OrthographicCamera;
    const visibleHeight = (ortho.top - ortho.bottom) / ortho.zoom;
    return visibleHeight / heightCss;
  }
  const persp = cam as THREE.PerspectiveCamera;
  const dist = persp.position.distanceTo(camera.controls.target);
  const visibleHeight =
    2 * dist * Math.tan(THREE.MathUtils.degToRad(persp.fov) / 2);
  return visibleHeight / heightCss;
}

const TARGET_PX_PER_MAJOR = 90;

/**
 * Choose a "nice" rounding for the major cell size so each cell on screen
 * lands on a 1/2/5 × 10^n mm value (1mm, 2mm, 5mm, 10mm, 20mm…). The
 * `mmPerPx` input is how many world-mm one CSS pixel currently represents;
 * we target ~`TARGET_PX_PER_MAJOR` pixels between major lines so the grid
 * has comfortable spacing at any zoom.
 */
function pickGridStep(mmPerPx: number): { major: number; minor: number } {
  const rawMajor = mmPerPx * TARGET_PX_PER_MAJOR;
  const log10 = Math.floor(Math.log10(Math.max(rawMajor, 1e-6)));
  const base = Math.pow(10, log10);
  const norm = rawMajor / base;
  let mult: number;
  if (norm < 1.5) mult = 1;
  else if (norm < 3.5) mult = 2;
  else if (norm < 7.5) mult = 5;
  else mult = 10;
  const major = Math.max(mult * base, 0.1);
  return { major, minor: major / 5 };
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  width: number,
  height: number,
  spacing: number,
): void {
  if (spacing < 4) return; // too dense; skip layer
  ctx.beginPath();
  // Vertical lines, mirrored around centre.
  for (let x = cx; x <= width; x += spacing) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let x = cx - spacing; x >= 0; x -= spacing) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = cy; y <= height; y += spacing) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  for (let y = cy - spacing; y >= 0; y -= spacing) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();
}
