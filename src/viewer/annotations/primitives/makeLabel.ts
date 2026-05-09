import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

export type LabelVariant =
  | 'measurement' /* small white-on-panel readout, click-through */
  | 'note' /* larger interactive bubble for Note tool */;

const CSS_BASE = `
  pointer-events: none;
  user-select: none;
  font-family: var(--font-body, 'Inter', sans-serif);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--text, #e7eaf0);
  background: var(--bg-panel, rgba(22, 26, 34, 0.92));
  border: 1px solid var(--border, #232a35);
  padding: 3px 8px;
  border-radius: 6px;
  white-space: nowrap;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
  transform: translate(-50%, -120%);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
`.replace(/\s+/g, ' ');

const CSS_NOTE = `
  pointer-events: auto;
  user-select: text;
  font-family: var(--font-body, 'Inter', sans-serif);
  font-size: 12px;
  color: var(--text, #e7eaf0);
  background: var(--bg-panel, rgba(22, 26, 34, 0.95));
  border: 1px solid var(--border, #232a35);
  padding: 8px 10px;
  border-radius: 8px;
  max-width: 240px;
  min-width: 80px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.55);
  transform: translate(-50%, calc(-100% - 16px));
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  line-height: 1.4;
`.replace(/\s+/g, ' ');

export interface MeasurementLabel {
  object: CSS2DObject;
  setText: (text: string) => void;
  setSelected: (selected: boolean) => void;
  setVisible: (v: boolean) => void;
  dispose: () => void;
}

export function makeMeasurementLabel(initial: string = ''): MeasurementLabel {
  const el = document.createElement('div');
  el.style.cssText = CSS_BASE;
  el.textContent = initial;
  el.dataset.annotationLabel = 'measurement';
  const obj = new CSS2DObject(el);
  obj.userData.toolRaycast = 'skip';

  return {
    object: obj,
    setText(text) {
      el.textContent = text;
    },
    setSelected(selected) {
      el.style.borderColor = selected
        ? 'var(--accent, #f37021)'
        : 'var(--border, #232a35)';
      el.style.color = selected ? 'var(--accent, #f37021)' : 'var(--text, #e7eaf0)';
    },
    setVisible(v) {
      el.style.display = v ? '' : 'none';
    },
    dispose() {
      obj.removeFromParent();
      if (el.parentNode) el.parentNode.removeChild(el);
    },
  };
}

export interface NoteBubbleHandlers {
  onCommit: (text: string) => void;
  onCancel: () => void;
  onRequestEdit?: () => void;
  initialText?: string;
  /** When true, opens in editing mode immediately. */
  startEditing?: boolean;
}

export interface NoteBubble {
  object: CSS2DObject;
  setText: (text: string) => void;
  setSelected: (selected: boolean) => void;
  setVisible: (v: boolean) => void;
  startEditing: () => void;
  finishEditing: () => void;
  dispose: () => void;
}

/**
 * Interactive note bubble — read-only div by default, switches to a textarea
 * on edit. Click-through is OFF (pointer-events: auto) so it can capture text
 * input and click events.
 */
export function makeNoteBubble(handlers: NoteBubbleHandlers): NoteBubble {
  const el = document.createElement('div');
  el.style.cssText = CSS_NOTE;
  el.dataset.annotationLabel = 'note';

  const display = document.createElement('div');
  display.style.cssText = 'white-space: pre-wrap; word-wrap: break-word;';

  const textarea = document.createElement('textarea');
  textarea.style.cssText = `
    width: 100%;
    min-width: 180px;
    background: transparent;
    border: 0;
    outline: none;
    color: inherit;
    font: inherit;
    resize: vertical;
    line-height: 1.4;
  `.replace(/\s+/g, ' ');
  textarea.rows = 2;
  textarea.placeholder = 'Type a note…';

  let editing = false;
  let currentText = handlers.initialText ?? '';
  display.textContent = currentText;

  const commit = (): void => {
    const next = textarea.value.trim();
    currentText = next;
    display.textContent = next;
    editing = false;
    el.replaceChild(display, textarea);
    handlers.onCommit(next);
  };

  const cancel = (): void => {
    editing = false;
    textarea.value = currentText;
    el.replaceChild(display, textarea);
    handlers.onCancel();
  };

  const startEditing = (): void => {
    if (editing) return;
    editing = true;
    textarea.value = currentText;
    el.replaceChild(textarea, display);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.select();
    });
  };

  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
    e.stopPropagation();
  });

  textarea.addEventListener('blur', () => {
    if (editing) commit();
  });

  // Drag/click on bubble shouldn't propagate to canvas listeners.
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    if (!editing) {
      handlers.onRequestEdit?.();
      startEditing();
    }
  });

  el.appendChild(handlers.startEditing ? textarea : display);
  if (handlers.startEditing) {
    requestAnimationFrame(() => {
      editing = true;
      textarea.focus();
      textarea.select();
    });
  }

  const obj = new CSS2DObject(el);
  obj.userData.toolRaycast = 'skip';

  return {
    object: obj,
    setText(text) {
      currentText = text;
      display.textContent = text;
      textarea.value = text;
    },
    setSelected(selected) {
      el.style.borderColor = selected
        ? 'var(--accent, #f37021)'
        : 'var(--border, #232a35)';
      el.style.boxShadow = selected
        ? '0 0 0 2px var(--accent-ring, rgba(243, 112, 33, 0.45)), 0 6px 18px rgba(0, 0, 0, 0.55)'
        : '0 6px 18px rgba(0, 0, 0, 0.55)';
    },
    setVisible(v) {
      el.style.display = v ? '' : 'none';
    },
    startEditing,
    finishEditing() {
      if (editing) commit();
    },
    dispose() {
      obj.removeFromParent();
      if (el.parentNode) el.parentNode.removeChild(el);
    },
  };
}
