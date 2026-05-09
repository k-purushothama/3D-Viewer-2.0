import {
  Check,
  Crosshair,
  Download,
  FlipHorizontal2,
  FolderDown,
  FolderOpen,
  Grid3x3,
  Layers,
  LayoutGrid,
  MessageSquarePlus,
  Moon,
  Move3d,
  PenLine,
  Plus,
  Redo2,
  Save,
  Scissors,
  SquareAsterisk,
  Spline as SplineIcon,
  Square,
  Sun,
  Triangle,
  Undo2,
} from 'lucide-react';
import { useUIStore } from '@/store';
import { useViewer } from '@/app/ViewerProvider';
import type { ToolId } from '@/viewer';
import { ToolbarButton } from './ToolbarButton';
import { ShapeLibraryPopover } from '@/components/primitives/ShapeLibraryPopover';
import styles from './Toolbar.module.css';

export function Toolbar() {
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const isDark = theme === 'dark';
  const { pickFiles, pickFolder, activeToolId, toggleTool, history } = useViewer();

  const isActive = (id: ToolId) => activeToolId === id;
  const onTool = (id: ToolId) => () => toggleTool(id);

  return (
    <aside className={styles.toolbar} aria-label="Tools">
      <ToolbarButton
        icon={<Plus size={18} strokeWidth={2} />}
        label="Import files"
        variant="primary"
        shortcut="N"
        onClick={pickFiles}
      />
      <ToolbarButton
        icon={<FolderOpen size={18} strokeWidth={1.75} />}
        label="Open folder"
        shortcut="O"
        onClick={pickFolder}
      />
      <ShapeLibraryPopover />

      <Divider />

      <ToolbarButton
        icon={<LayoutGrid size={18} strokeWidth={1.75} />}
        label="Layout"
        variant="info"
        active
      />
      <ToolbarButton
        icon={
          isDark ? (
            <Moon size={18} strokeWidth={1.75} />
          ) : (
            <Sun size={18} strokeWidth={1.75} />
          )
        }
        label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
      />

      <Divider />

      <ToolbarButton
        icon={<Undo2 size={18} strokeWidth={1.75} />}
        label="Undo"
        shortcut="⌘Z"
        onClick={() => history?.undo()}
      />
      <ToolbarButton
        icon={<Redo2 size={18} strokeWidth={1.75} />}
        label="Redo"
        shortcut="⌘⇧Z"
        onClick={() => history?.redo()}
      />

      <Divider />

      <ToolbarButton
        icon={<Crosshair size={18} strokeWidth={1.75} />}
        label="Landmark"
      />
      <ToolbarButton
        icon={<PenLine size={18} strokeWidth={1.75} />}
        label="Distance"
        active={isActive('distance')}
        onClick={onTool('distance')}
      />
      <ToolbarButton
        icon={<Triangle size={18} strokeWidth={1.75} />}
        label="Angle"
        active={isActive('angle')}
        onClick={onTool('angle')}
      />
      <ToolbarButton
        icon={<SplineIcon size={18} strokeWidth={1.75} />}
        label="Spline"
        active={isActive('spline')}
        onClick={onTool('spline')}
      />
      <ToolbarButton
        icon={<MessageSquarePlus size={18} strokeWidth={1.75} />}
        label="Note"
        active={isActive('note3d')}
        onClick={onTool('note3d')}
      />
      <ToolbarButton icon={<Grid3x3 size={18} strokeWidth={1.75} />} label="Grid" />

      <Divider />

      {/* Geometry tools */}
      <ToolbarButton
        icon={<Move3d size={18} strokeWidth={1.75} />}
        label="Transform"
        shortcut="T/R/S"
        active={isActive('transform')}
        onClick={onTool('transform')}
      />
      <ToolbarButton
        icon={<Square size={18} strokeWidth={1.75} />}
        label="Plane"
        active={isActive('plane')}
        onClick={onTool('plane')}
      />
      <ToolbarButton
        icon={<FlipHorizontal2 size={18} strokeWidth={1.75} />}
        label="Mirror"
        active={isActive('mirror')}
        onClick={onTool('mirror')}
      />
      <ToolbarButton
        icon={<Layers size={18} strokeWidth={1.75} />}
        label="Section"
        active={isActive('section')}
        onClick={onTool('section')}
      />
      <ToolbarButton
        icon={<Scissors size={18} strokeWidth={1.75} />}
        label="Cut"
        active={isActive('cut')}
        onClick={onTool('cut')}
      />
      <ToolbarButton
        icon={<SquareAsterisk size={18} strokeWidth={1.75} />}
        label="Boolean"
        active={isActive('boolean')}
        onClick={onTool('boolean')}
      />

      <Divider />

      <ToolbarButton icon={<Download size={18} strokeWidth={1.75} />} label="Download" />
      <ToolbarButton icon={<Save size={18} strokeWidth={1.75} />} label="Save" shortcut="⌘S" />
      <ToolbarButton icon={<FolderDown size={18} strokeWidth={1.75} />} label="Save As" shortcut="⌘⇧S" />

      <Divider />

      <ToolbarButton icon={<Check size={18} strokeWidth={2} />} label="Confirm" />
    </aside>
  );
}

function Divider() {
  return (
    <div className={styles.divider} role="separator" aria-orientation="horizontal" />
  );
}
