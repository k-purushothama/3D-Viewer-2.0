import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Circle as CircleIcon,
  Download,
  Eraser,
  Pen,
  Redo2,
  Send,
  Square as SquareIcon,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { toast } from '@/store';
import styles from './ScreenshotAnnotateModal.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

type Tool = 'pen' | 'rect' | 'circle' | 'text' | 'eraser';

interface BasePath {
  id: string;
  color: string;
  size: number;
}
interface PenStroke extends BasePath {
  kind: 'pen';
  points: Array<{ x: number; y: number }>;
}
interface RectStroke extends BasePath {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
}
interface CircleStroke extends BasePath {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
}
interface TextStroke extends BasePath {
  kind: 'text';
  x: number;
  y: number;
  text: string;
}
type Stroke = PenStroke | RectStroke | CircleStroke | TextStroke;

const COLORS = [
  '#f37021',
  '#dc2626',
  '#7c3aed',
  '#10b981',
  '#0ea5e9',
  '#000000',
  '#ffffff',
  '#9aa3af',
];

let strokeCounter = 0;
const newId = () => `s${++strokeCounter}`;

export function ScreenshotAnnotateModal({ open, onClose }: Props) {
  const { manager } = useViewer();
  const [imageURL, setImageURL] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState<string>(COLORS[0]!);
  const [size, setSize] = useState<number>(3);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [pendingText, setPendingText] = useState<{
    x: number;
    y: number;
    value: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{
    active: boolean;
    start: { x: number; y: number } | null;
    current: Stroke | null;
  }>({ active: false, start: null, current: null });

  // -------- Capture screenshot when opening --------
  useEffect(() => {
    if (!open || !manager) return;
    setStrokes([]);
    setRedoStack([]);
    setPendingText(null);
    const url = manager.captureScreenshot();
    if (!url) {
      toast.error('Couldn\'t capture screenshot.');
      onClose();
      return;
    }
    setImageURL(url);
    const img = new Image();
    img.onload = () => setImageSize({ w: img.width, h: img.height });
    img.src = url;
  }, [open, manager, onClose]);

  // -------- Esc handler --------
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingText) {
          setPendingText(null);
          return;
        }
        e.stopPropagation();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) onRedo();
        else onUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingText, strokes, redoStack]);

  // -------- Re-render annotations canvas --------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageSize.w) return;
    canvas.width = imageSize.w;
    canvas.height = imageSize.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokes) drawStroke(ctx, stroke);
  }, [strokes, imageSize]);

  if (!open || typeof document === 'undefined') return null;

  // -------- Tool / color / size handlers --------
  const onUndo = () => {
    setStrokes((curr) => {
      if (curr.length === 0) return curr;
      const next = curr.slice(0, -1);
      const last = curr[curr.length - 1]!;
      setRedoStack((r) => [...r, last]);
      return next;
    });
  };
  const onRedo = () => {
    setRedoStack((rs) => {
      if (rs.length === 0) return rs;
      const next = rs.slice(0, -1);
      const last = rs[rs.length - 1]!;
      setStrokes((s) => [...s, last]);
      return next;
    });
  };

  // -------- Pointer interactions on canvas --------
  const canvasToImage = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pendingText) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = canvasToImage(e);

    if (tool === 'text') {
      setPendingText({ x: p.x, y: p.y, value: '' });
      return;
    }
    if (tool === 'eraser') {
      drawing.current.active = true;
      drawing.current.start = p;
      drawing.current.current = {
        kind: 'pen',
        id: newId(),
        color: '__erase__',
        size: size * 4,
        points: [p],
      };
      setStrokes((s) => [...s, drawing.current.current as Stroke]);
      setRedoStack([]);
      return;
    }
    drawing.current.active = true;
    drawing.current.start = p;
    if (tool === 'pen') {
      drawing.current.current = {
        kind: 'pen',
        id: newId(),
        color,
        size,
        points: [p],
      };
    } else if (tool === 'rect') {
      drawing.current.current = {
        kind: 'rect',
        id: newId(),
        color,
        size,
        x: p.x,
        y: p.y,
        w: 0,
        h: 0,
      };
    } else if (tool === 'circle') {
      drawing.current.current = {
        kind: 'circle',
        id: newId(),
        color,
        size,
        cx: p.x,
        cy: p.y,
        r: 0,
      };
    }
    setStrokes((s) => [...s, drawing.current.current as Stroke]);
    setRedoStack([]);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current.active || !drawing.current.current) return;
    const p = canvasToImage(e);
    const cur = drawing.current.current;
    if (cur.kind === 'pen') {
      cur.points.push(p);
    } else if (cur.kind === 'rect') {
      const start = drawing.current.start!;
      cur.x = Math.min(start.x, p.x);
      cur.y = Math.min(start.y, p.y);
      cur.w = Math.abs(p.x - start.x);
      cur.h = Math.abs(p.y - start.y);
    } else if (cur.kind === 'circle') {
      const start = drawing.current.start!;
      cur.cx = (start.x + p.x) / 2;
      cur.cy = (start.y + p.y) / 2;
      cur.r = Math.hypot(p.x - start.x, p.y - start.y) / 2;
    }
    // Trigger re-render: replace last stroke with mutated copy. We mutate
    // in place but call setStrokes with a new array to invalidate the effect.
    setStrokes((curr) => [...curr]);
  };

  const onPointerUp = () => {
    drawing.current.active = false;
    drawing.current.current = null;
    drawing.current.start = null;
  };

  const commitText = () => {
    if (!pendingText) return;
    if (pendingText.value.trim().length > 0) {
      const stroke: TextStroke = {
        kind: 'text',
        id: newId(),
        color,
        size: 18 + size * 2,
        x: pendingText.x,
        y: pendingText.y,
        text: pendingText.value,
      };
      setStrokes((s) => [...s, stroke]);
      setRedoStack([]);
    }
    setPendingText(null);
  };

  // -------- Saving / sending --------
  const composite = (withAnnotations: boolean): string | null => {
    if (!imageURL || !imageSize.w) return null;
    const out = document.createElement('canvas');
    out.width = imageSize.w;
    out.height = imageSize.h;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const img = new Image();
    img.src = imageURL;
    // Image is already loaded (we set imageSize after onload)
    ctx.drawImage(img, 0, 0);
    if (withAnnotations) {
      for (const stroke of strokes) drawStroke(ctx, stroke);
    }
    return out.toDataURL('image/png');
  };

  const downloadAs = (filename: string, dataUrl: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const onSavePlain = () => {
    if (!imageURL) return;
    downloadAs(`screenshot-${Date.now()}.png`, imageURL);
    toast.success('Screenshot saved.');
  };

  const onSaveAnnotated = () => {
    const dataUrl = composite(true);
    if (!dataUrl) return;
    downloadAs(`screenshot-annotated-${Date.now()}.png`, dataUrl);
    toast.success('Annotated screenshot saved.');
  };

  const onSendToChat = () => {
    toast.info('Sent to chat — chat module is coming soon.');
    onClose();
  };

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Annotate screenshot"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <h2 className={styles.title}>Annotate Screenshot</h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </header>

        <div className={styles.toolbar}>
          <ToolBtn
            active={tool === 'pen'}
            onClick={() => setTool('pen')}
            label="Pen"
          >
            <Pen size={14} strokeWidth={2} />
          </ToolBtn>
          <ToolBtn
            active={tool === 'rect'}
            onClick={() => setTool('rect')}
            label="Rectangle"
          >
            <SquareIcon size={14} strokeWidth={2} />
          </ToolBtn>
          <ToolBtn
            active={tool === 'circle'}
            onClick={() => setTool('circle')}
            label="Circle"
          >
            <CircleIcon size={14} strokeWidth={2} />
          </ToolBtn>
          <ToolBtn
            active={tool === 'text'}
            onClick={() => setTool('text')}
            label="Text"
          >
            <Type size={14} strokeWidth={2} />
          </ToolBtn>
          <ToolBtn
            active={tool === 'eraser'}
            onClick={() => setTool('eraser')}
            label="Eraser"
          >
            <Eraser size={14} strokeWidth={2} />
          </ToolBtn>

          <span className={styles.divider} />

          <div className={styles.swatches}>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={styles.swatch}
                data-active={color === c || undefined}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>

          <span className={styles.divider} />

          <div className={styles.sizeGroup}>
            <span className={styles.sizeLabel}>Size:</span>
            <input
              type="range"
              min={1}
              max={12}
              value={size}
              onChange={(e) => setSize(parseInt(e.target.value, 10))}
              className={styles.sizeRange}
              aria-label="Stroke size"
            />
            <span className={styles.sizeValue}>{size}</span>
          </div>

          <span className={styles.spacer} />

          <ToolBtn
            onClick={onUndo}
            label="Undo"
            disabled={strokes.length === 0}
          >
            <Undo2 size={14} strokeWidth={2} />
          </ToolBtn>
          <ToolBtn
            onClick={onRedo}
            label="Redo"
            disabled={redoStack.length === 0}
          >
            <Redo2 size={14} strokeWidth={2} />
          </ToolBtn>
        </div>

        <div className={styles.canvasArea}>
          {imageURL && (
            <div
              className={styles.canvasInner}
              style={{
                aspectRatio: imageSize.w
                  ? `${imageSize.w} / ${imageSize.h}`
                  : undefined,
              }}
            >
              <img src={imageURL} className={styles.image} alt="screenshot" />
              <canvas
                ref={canvasRef}
                className={styles.canvas}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerLeave={onPointerUp}
                style={{ cursor: tool === 'text' ? 'text' : 'crosshair' }}
              />
              {pendingText && (
                <textarea
                  autoFocus
                  className={styles.textInput}
                  value={pendingText.value}
                  onChange={(e) =>
                    setPendingText({
                      ...pendingText,
                      value: e.target.value,
                    })
                  }
                  onBlur={commitText}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      commitText();
                    }
                  }}
                  style={{
                    left: `${(pendingText.x / imageSize.w) * 100}%`,
                    top: `${(pendingText.y / imageSize.h) * 100}%`,
                    color,
                    fontSize: `${(18 + size * 2) * 0.6}px`,
                  }}
                  placeholder="Type…"
                />
              )}
            </div>
          )}
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onClose}
          >
            Cancel
          </button>
          <span className={styles.spacer} />
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onSavePlain}
          >
            <Download size={13} strokeWidth={2} />
            <span>Save PNG</span>
          </button>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={onSaveAnnotated}
          >
            <Download size={13} strokeWidth={2} />
            <span>Save with Annotations</span>
          </button>
          <button
            type="button"
            className={styles.btnAccent}
            onClick={onSendToChat}
          >
            <Send size={13} strokeWidth={2} />
            <span>Send to Chat</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function ToolBtn({
  active,
  onClick,
  label,
  disabled,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={styles.toolBtn}
      data-active={active || undefined}
      disabled={disabled}
      onClick={onClick}
      title={label}
      aria-label={label}
    >
      {children}
    </button>
  );
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  if (stroke.kind === 'pen') {
    if (stroke.color === '__erase__') {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = stroke.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const pts = stroke.points;
      if (pts.length === 0) {
        ctx.restore();
        return;
      }
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const pts = stroke.points;
    if (pts.length === 0) return;
    ctx.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
    ctx.stroke();
  } else if (stroke.kind === 'rect') {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.strokeRect(stroke.x, stroke.y, stroke.w, stroke.h);
  } else if (stroke.kind === 'circle') {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    ctx.arc(stroke.cx, stroke.cy, Math.max(0, stroke.r), 0, Math.PI * 2);
    ctx.stroke();
  } else if (stroke.kind === 'text') {
    ctx.fillStyle = stroke.color;
    ctx.font = `600 ${stroke.size}px var(--font-body, system-ui)`;
    ctx.textBaseline = 'top';
    const lines = stroke.text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i]!, stroke.x, stroke.y + i * stroke.size * 1.2);
    }
  }
}
