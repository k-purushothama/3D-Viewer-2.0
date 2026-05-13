import {
  FlipHorizontal2,
  FolderOpen,
  FolderUp,
  Grid3x3,
  Layers,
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
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  useUIStore,
  useCollectionsStore,
  useLoaderStore,
  toast,
} from '@/store';
import { useViewer } from '@/app/ViewerProvider';
import type { ToolId } from '@/viewer';
import {
  buildPlanSnapshot,
  downloadPlanFile,
  loadPlanFromText,
} from '@/serialization/planSerializer';
import { ToolbarButton } from './ToolbarButton';
import { ShapeLibraryPopover } from '@/components/primitives/ShapeLibraryPopover';
import { LayoutPicker } from './LayoutPicker';
import { ExportDialog } from './ExportDialog';
import styles from './Toolbar.module.css';

export function Toolbar() {
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const showGrid = useUIStore((s) => s.showGrid);
  const toggleGrid = useUIStore((s) => s.toggleGrid);
  const isDark = theme === 'dark';
  const { pickFiles, pickFolder, manager, activeToolId, toggleTool, history } =
    useViewer();
  const collectionsStore = useCollectionsStore();
  const loadInputRef = useRef<HTMLInputElement | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const isActive = (id: ToolId) => activeToolId === id;
  const onTool = (id: ToolId) => () => toggleTool(id);

  const onSavePlan = () => {
    if (!manager) {
      toast.warning('Viewer not ready yet.');
      return;
    }
    try {
      const snapshot = buildPlanSnapshot(manager, collectionsStore.collections);
      downloadPlanFile(snapshot);
      const counts =
        snapshot.sceneObjects.length +
        snapshot.planes.length +
        snapshot.sections.length +
        snapshot.annotations.length;
      toast.success(
        `Planning saved (${counts} item${counts === 1 ? '' : 's'}).`,
      );
    } catch (err) {
      toast.error(
        `Save failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const onLoadClick = () => {
    if (!manager) {
      toast.warning('Viewer not ready yet.');
      return;
    }
    loadInputRef.current?.click();
  };

  const onLoadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file || !manager) return;
    const handle = useLoaderStore.getState().begin({
      title: 'Loading planning…',
      detail: `Reading ${file.name}`,
      progress: 0,
    });
    try {
      const text = await file.text();
      handle.update({ detail: 'Parsing JSON', progress: 0.1 });
      const result = await loadPlanFromText(text, manager, {
        replaceAll: collectionsStore.replaceAll,
        onProgress: (stage, fraction) => {
          handle.update({ detail: stage, progress: fraction });
        },
      });
      handle.end();
      if (!result.ok) {
        toast.error(result.error ?? 'Couldn\'t load planning file.');
        return;
      }
      const { objects, planes, sections, stages, annotations } = result.counts;
      const parts: string[] = [];
      parts.push(`${objects} object${objects === 1 ? '' : 's'}`);
      parts.push(`${planes} plane${planes === 1 ? '' : 's'}`);
      parts.push(`${sections} section${sections === 1 ? '' : 's'}`);
      parts.push(`${annotations} annotation${annotations === 1 ? '' : 's'}`);
      parts.push(`${stages} stage${stages === 1 ? '' : 's'}`);
      toast.success(`Loaded ${parts.join(', ')}.`);
    } catch (err) {
      handle.end();
      toast.error(
        `Load failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  return (
    <aside className={styles.toolbar} aria-label="Tools">
      <ToolbarButton
        icon={<Plus size={18} strokeWidth={2} />}
        label="Import files"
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

      <LayoutPicker />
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
      <ToolbarButton
        icon={<Grid3x3 size={18} strokeWidth={1.75} />}
        label="Grid"
        active={showGrid}
        onClick={toggleGrid}
      />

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

      <ToolbarButton
        icon={<FolderUp size={18} strokeWidth={1.75} />}
        label="Export"
        onClick={() => {
          if (!manager) {
            toast.warning('Viewer not ready yet.');
            return;
          }
          setExportOpen(true);
        }}
      />
      <ToolbarButton
        icon={<Save size={18} strokeWidth={1.75} />}
        label="Save planning"
        shortcut="⌘S"
        onClick={onSavePlan}
      />
      <ToolbarButton
        icon={<Upload size={18} strokeWidth={1.75} />}
        label="Load planning"
        shortcut="⌘⇧O"
        onClick={onLoadClick}
      />
      <input
        ref={loadInputRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={onLoadFile}
      />

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
    </aside>
  );
}

function Divider() {
  return (
    <div className={styles.divider} role="separator" aria-orientation="horizontal" />
  );
}
