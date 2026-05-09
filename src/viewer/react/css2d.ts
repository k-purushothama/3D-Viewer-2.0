import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

/**
 * Factory for the CSS2D renderer used to overlay HTML labels (measurement
 * readouts, note bubbles) over the WebGL canvas.
 *
 * The DOM element is positioned absolutely over the canvas; pointer-events
 * default to none so the canvas keeps receiving them. Specific labels (note
 * bubbles) override pointer-events: auto on themselves.
 */
export function createCSS2DRenderer(): CSS2DRenderer {
  const renderer = new CSS2DRenderer();
  const dom = renderer.domElement;
  dom.style.position = 'absolute';
  dom.style.inset = '0';
  dom.style.width = '100%';
  dom.style.height = '100%';
  dom.style.pointerEvents = 'none';
  dom.style.overflow = 'hidden';
  dom.classList.add('viewer-css2d');
  return renderer;
}
