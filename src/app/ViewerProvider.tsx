import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  SceneManager,
  SceneObjectRegistry,
  LoaderService,
  AnnotationRegistry,
  PlaneRegistry,
  SectionRegistry,
  SceneObjectSelection,
  ToolManager,
  UndoStack,
  DistanceTool,
  AngleTool,
  SplineTool,
  Note3DTool,
  TransformTool,
  PlaneTool,
  MirrorTool,
  SectionTool,
  CutTool,
  BooleanTool,
  PrimitiveFactory,
  CSGService,
  type CameraMode,
  type ToolId,
  type Tool,
} from '@/viewer';
import {
  useUIStore,
  useStageStore,
  useCollectionsStore,
  useToolStore,
  useSelectionStore,
  useLoaderStore,
  toast,
} from '@/store';
import type { StageMeta } from '@/store';

interface ToolSet {
  distance: DistanceTool;
  angle: AngleTool;
  spline: SplineTool;
  note3d: Note3DTool;
  transform: TransformTool;
  plane: PlaneTool;
  mirror: MirrorTool;
  section: SectionTool;
  cut: CutTool;
  boolean: BooleanTool;
}

interface ViewerContextValue {
  canvasEl: HTMLCanvasElement;
  manager: SceneManager | null;
  registry: SceneObjectRegistry | null;
  loader: LoaderService | null;
  annotations: AnnotationRegistry | null;
  planes: PlaneRegistry | null;
  sections: SectionRegistry | null;
  selection: SceneObjectSelection | null;
  toolManager: ToolManager | null;
  history: UndoStack | null;
  /** Live tool instances (typed) so React components can call tool-specific methods. */
  tools: ToolSet | null;
  /** Imperative shape spawning. Pass kind + optional params/position; the
   *  factory selects a default name + color and adds it to the registry. */
  primitives: PrimitiveFactory | null;

  pickFiles: () => void;
  pickFolder: () => void;
  loadFiles: (files: ArrayLike<File>) => void;

  cameraMode: CameraMode;
  setCameraMode: (mode: CameraMode) => void;

  activeToolId: ToolId;
  setActiveTool: (id: ToolId) => void;
  toggleTool: (id: ToolId) => void;
}

const ViewerContext = createContext<ViewerContextValue | null>(null);

export function useViewer(): ViewerContextValue {
  const ctx = useContext(ViewerContext);
  if (!ctx) throw new Error('useViewer must be used inside <ViewerProvider>');
  return ctx;
}

interface ViewerProviderProps {
  children: ReactNode;
  initialCameraMode?: CameraMode;
}

export function ViewerProvider({
  children,
  initialCameraMode = 'orthographic',
}: ViewerProviderProps) {
  const [canvasEl] = useState<HTMLCanvasElement>(() => {
    const c = document.createElement('canvas');
    c.style.cssText =
      'display:block;width:100%;height:100%;outline:none;touch-action:none;';
    return c;
  });

  const [manager, setManager] = useState<SceneManager | null>(null);
  const [loader, setLoader] = useState<LoaderService | null>(null);
  const [tools, setTools] = useState<ToolSet | null>(null);
  const [primitives, setPrimitives] = useState<PrimitiveFactory | null>(null);
  const [cameraMode, setCameraModeState] = useState<CameraMode>(initialCameraMode);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const activeStage = useUIStore((s) => s.activeStage);
  const theme = useUIStore((s) => s.theme);
  const stageId = activeStage;
  const setActiveStageInUIStore = useUIStore((s) => s.setActiveStage);
  const syncStageStore = useStageStore((s) => s.sync);
  const ensureDefault = useCollectionsStore((s) => s.ensureDefault);
  const activeToolId = useToolStore((s) => s.activeId);
  const setActiveToolStore = useToolStore((s) => s.set);
  const toggleToolStore = useToolStore((s) => s.toggle);
  const setSelectedObjectInStore = useSelectionStore((s) => s.set);

  // ------ Lifecycle ------
  useEffect(() => {
    const m = new SceneManager({
      canvas: canvasEl,
      initialCameraMode,
      showGrid: false,
    });
    const l = new LoaderService(m, m.stages, m.sceneObjects, m.registry);
    const csg = new CSGService({
      onNotice: (message, kind) => {
        if (kind === 'error') toast.error(message);
        else if (kind === 'warning') toast.warning(message);
        else toast.info(message);
      },
    });
    const primitiveFactory = new PrimitiveFactory(m, m.sceneObjects);
    const cutTool = new CutTool(csg);
    const booleanTool = new BooleanTool(csg);

    // Forward tool notices to toasts.
    cutTool.onNotice(({ message, kind }) => {
      if (kind === 'error') toast.error(message);
      else if (kind === 'warning') toast.warning(message);
      else if (kind === 'success') toast.success(message);
      else toast.info(message);
    });
    booleanTool.onNotice(({ message }) => toast.warning(message));

    const toolset: ToolSet = {
      distance: new DistanceTool(),
      angle: new AngleTool(),
      spline: new SplineTool(),
      note3d: new Note3DTool(),
      transform: new TransformTool(),
      plane: new PlaneTool(),
      mirror: new MirrorTool(),
      section: new SectionTool(),
      cut: cutTool,
      boolean: booleanTool,
    };

    setManager(m);
    setLoader(l);
    setTools(toolset);
    setPrimitives(primitiveFactory);
    setCameraModeState(m.getCameraMode());

    return () => {
      m.tools.setActive(null);
      csg.dispose();
      l.dispose();
      m.dispose();
      setManager(null);
      setLoader(null);
      setTools(null);
      setPrimitives(null);
    };
  }, [canvasEl, initialCameraMode]);

  // Mirror engine cameraMode → React state.
  useEffect(() => {
    if (!manager) return;
    return manager.bus.on('cameraModeChange', (e) =>
      setCameraModeState(e.mode),
    );
  }, [manager]);

  // Re-apply the viewport background whenever the theme changes so the 3D
  // canvas stays in step with the rest of the UI (white-grey in light mode,
  // near-black in dark mode).
  useEffect(() => {
    if (!manager) return;
    const bg = theme === 'dark' ? '#0a0c10' : '#f0f2f6';
    manager.setBackgroundColor(bg);
  }, [manager, theme]);

  // Sync engine selection → UI selectionStore.
  useEffect(() => {
    if (!manager) {
      setSelectedObjectInStore(null);
      return;
    }
    setSelectedObjectInStore(manager.selection.getId(), manager.selection.getIds());
    return manager.selection.bus.on('changed', (e) => {
      setSelectedObjectInStore(e.id, e.ids);
    });
  }, [manager, setSelectedObjectInStore]);

  // Sync UI store's active stage with the engine — instant snap so tab
  // clicks feel responsive. The Play button uses the animator for smooth
  // morphs; clicking a specific tab is a quick navigation, not a tour.
  useEffect(() => {
    if (!manager) return;
    if (!manager.stages.getStage(stageId)) return;
    if (manager.stages.getActiveId() === stageId) return;
    // Cancel any in-flight loop so it doesn't fight the explicit selection.
    if (manager.stageAnimator.getProgress().state !== 'idle') {
      manager.stageAnimator.stop();
    }
    manager.stages.setActive(stageId);
    manager.requestRender();
  }, [manager, stageId]);

  // Sync the engine's StageRegistry → React stageStore (one source of truth
  // for the StageSwitcher / popover).
  useEffect(() => {
    if (!manager) return;
    const sync = () => {
      const list = manager.stages.list();
      const ids = list.map((s) => s.id);
      const byId: Record<string, StageMeta> = {};
      for (const s of list) {
        byId[s.id] = {
          id: s.id,
          label: s.label,
          protected: s.protected,
          memberCount: s.memberCount(),
        };
      }
      syncStageStore({
        ids,
        byId,
        activeId: manager.stages.getActiveId() ?? ids[0] ?? 'preOp',
      });
    };
    sync();
    const offs = [
      manager.bus.on('stagesChanged', sync),
      manager.bus.on('stageMembersChanged', sync),
      manager.bus.on('stageChange', (e) => {
        sync();
        // Reflect engine-driven stage changes (e.g. stage deletion fallback)
        // into the UI store so the active tab and the stage stay aligned.
        setActiveStageInUIStore(e.current);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [manager, syncStageStore, setActiveStageInUIStore]);

  // Ensure default collections exist for every stage we know about.
  useEffect(() => {
    if (!manager) return;
    const sync = () => {
      for (const s of manager.stages.list()) ensureDefault(s.id);
    };
    sync();
    return manager.bus.on('stagesChanged', sync);
  }, [manager, ensureDefault]);

  // toolStore.activeId → ToolManager.setActive(...).
  useEffect(() => {
    if (!manager || !tools) return;
    let next: Tool | null = null;
    switch (activeToolId) {
      case 'distance':
        next = tools.distance;
        break;
      case 'angle':
        next = tools.angle;
        break;
      case 'spline':
        next = tools.spline;
        break;
      case 'note3d':
        next = tools.note3d;
        break;
      case 'transform':
        next = tools.transform;
        break;
      case 'plane':
        next = tools.plane;
        break;
      case 'mirror':
        next = tools.mirror;
        break;
      case 'section':
        next = tools.section;
        break;
      case 'cut':
        next = tools.cut;
        break;
      case 'boolean':
        next = tools.boolean;
        break;
    }
    manager.tools.setActive(next);
  }, [activeToolId, manager, tools]);

  // Reverse sync: engine → store.
  useEffect(() => {
    if (!manager) return;
    return manager.tools.bus.on('toolChange', (e) => {
      setActiveToolStore(e.current);
    });
  }, [manager, setActiveToolStore]);

  // Reset toolStore on teardown.
  useEffect(() => {
    if (manager) return;
    setActiveToolStore('none');
  }, [manager, setActiveToolStore]);

  // ------ Imperative helpers ------
  const loadFiles = useCallback(
    (files: ArrayLike<File>) => {
      if (!loader) return;
      const supported = LoaderService.filterSupported(files);
      if (supported.length === 0) {
        const total = files.length;
        if (total > 0) {
          toast.warning(
            `Skipped ${total} file${total === 1 ? '' : 's'} — only STL, OBJ, and 3MF are supported.`,
          );
        }
        return;
      }
      const def = ensureDefault(stageId);
      const handle = useLoaderStore.getState().begin({
        title: `Importing ${supported.length} file${supported.length === 1 ? '' : 's'}…`,
        detail: `Preparing ${supported[0]?.name ?? ''}`,
        progress: 0,
      });
      void loader
        .loadFiles(supported, {
          stageId,
          collectionId: def.id,
          onFileStart: (file, index) => {
            handle.update({
              detail: `Parsing ${file.name} (${index + 1} of ${supported.length})`,
              progress: index / supported.length,
            });
          },
          onFileEnd: (_file, index) => {
            handle.update({
              progress: (index + 1) / supported.length,
            });
          },
        })
        .then((results) => {
          handle.end();
          const failures = results.filter((r) => !r.ok);
          for (const f of failures) {
            toast.error(`Couldn't load ${f.fileName}: ${f.message}`);
          }
          const okCount = results.filter((r) => r.ok).length;
          if (okCount > 0 && failures.length === 0) {
            toast.success(
              `Loaded ${okCount} ${okCount === 1 ? 'object' : 'objects'}.`,
            );
          } else if (okCount > 0 && failures.length > 0) {
            toast.info(
              `Loaded ${okCount} of ${results.length} files; check warnings.`,
            );
          }
        })
        .catch((err) => {
          handle.end();
          toast.error(
            `Import failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    },
    [loader, stageId, ensureDefault],
  );

  const pickFiles = useCallback(() => fileInputRef.current?.click(), []);
  const pickFolder = useCallback(() => folderInputRef.current?.click(), []);

  const setCameraMode = useCallback(
    (mode: CameraMode) => {
      if (!manager) return;
      manager.setCameraMode(mode);
      setCameraModeState(mode);
    },
    [manager],
  );

  const setActiveTool = useCallback(
    (id: ToolId) => setActiveToolStore(id),
    [setActiveToolStore],
  );

  const toggleTool = useCallback(
    (id: ToolId) => toggleToolStore(id),
    [toggleToolStore],
  );

  const value = useMemo<ViewerContextValue>(
    () => ({
      canvasEl,
      manager,
      registry: manager?.sceneObjects ?? null,
      loader,
      annotations: manager?.annotations ?? null,
      planes: manager?.planes ?? null,
      sections: manager?.sections ?? null,
      selection: manager?.selection ?? null,
      toolManager: manager?.tools ?? null,
      history: manager?.history ?? null,
      tools,
      primitives,
      pickFiles,
      pickFolder,
      loadFiles,
      cameraMode,
      setCameraMode,
      activeToolId,
      setActiveTool,
      toggleTool,
    }),
    [
      canvasEl,
      manager,
      loader,
      tools,
      primitives,
      pickFiles,
      pickFolder,
      loadFiles,
      cameraMode,
      setCameraMode,
      activeToolId,
      setActiveTool,
      toggleTool,
    ],
  );

  return (
    <ViewerContext.Provider value={value}>
      {children}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".stl,.obj,.3mf"
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = e.currentTarget.files;
          if (files) loadFiles(files);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        style={{ display: 'none' }}
        {...({
          webkitdirectory: '',
          directory: '',
        } as Record<string, string>)}
        onChange={(e) => {
          const files = e.currentTarget.files;
          if (files) loadFiles(files);
          e.currentTarget.value = '';
        }}
      />
    </ViewerContext.Provider>
  );
}
