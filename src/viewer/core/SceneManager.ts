import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

import { createRenderer } from './Renderer';
import { CameraController } from './CameraController';
import { LightingRig } from './LightingRig';
import { DisposalRegistry } from './DisposalRegistry';
import { EventBus } from './EventBus';
import { GridHelper } from '../helpers/GridHelper';
import { AxesHelper } from '../helpers/AxesHelper';
import { BackgroundHelper } from '../helpers/BackgroundHelper';
import { StageRegistry } from '../stages/StageRegistry';
import { StageAnimator } from '../stages/StageAnimator';
import { AnnotationLayer } from '../annotations/AnnotationLayer';
import { AnnotationRegistry } from '../annotations/AnnotationRegistry';
import { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import { SceneObjectSelection } from '../selection/SceneObjectSelection';
import { PlaneLayer } from '../geometry/PlaneLayer';
import { PlaneRegistry } from '../geometry/PlaneRegistry';
import { SectionRegistry } from '../sections/SectionRegistry';
import { ToolManager } from '../tools/ToolManager';
import { UndoStack } from '../history/UndoStack';
import { applyResolutionToAll } from '../annotations/primitives/makeLine2';
import { createCSS2DRenderer } from '../react/css2d';
import type { ControlPoint } from '../annotations/handles/ControlPoint';
import type {
  ViewerEvents,
  ViewerOptions,
  CameraMode,
  NamedView,
} from './types';

export class SceneManager {
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  readonly css2dRenderer: CSS2DRenderer;
  readonly camera: CameraController;
  readonly stages: StageRegistry;
  readonly stageAnimator: StageAnimator;
  readonly bus: EventBus<ViewerEvents>;
  readonly registry: DisposalRegistry;
  readonly grid: GridHelper;
  readonly axes: AxesHelper;
  readonly lighting: LightingRig;
  readonly background: BackgroundHelper;
  readonly annotationLayer: AnnotationLayer;
  readonly annotations: AnnotationRegistry;
  readonly sceneObjects: SceneObjectRegistry;
  readonly selection: SceneObjectSelection;
  readonly planeLayer: PlaneLayer;
  readonly planes: PlaneRegistry;
  readonly sections: SectionRegistry;
  readonly tools: ToolManager;
  readonly history: UndoStack;

  private needsRender = true;
  private continuousRenderHolds = 0;
  private rafId: number | null = null;
  private disposed = false;
  private viewportHeight = 600;

  constructor(options: ViewerOptions) {
    this.bus = new EventBus<ViewerEvents>();
    this.registry = new DisposalRegistry();
    this.scene = new THREE.Scene();

    this.background = new BackgroundHelper(this.scene);
    this.lighting = new LightingRig();
    this.scene.add(this.lighting.group);

    this.grid = new GridHelper(this.registry);
    this.grid.setVisible(options.showGrid ?? true);
    this.scene.add(this.grid.mesh);

    this.axes = new AxesHelper(this.registry, options.showAxes ?? false);
    this.scene.add(this.axes.mesh);

    this.renderer = createRenderer(options.canvas);
    this.css2dRenderer = createCSS2DRenderer();

    this.camera = new CameraController(
      options.canvas,
      this.requestRender,
      options.initialCameraMode ?? 'orthographic',
    );

    this.stages = new StageRegistry(this.scene, this.bus);

    const initialStages = options.initialStages ?? [
      { id: 'preOp', label: 'Pre-Op' },
      { id: 'postOp', label: 'Post-Op' },
    ];
    for (const init of initialStages) {
      this.stages.createStage({ ...init, protected: true });
    }
    if (initialStages[0]) this.stages.setActive(initialStages[0].id);

    this.annotationLayer = new AnnotationLayer(this.stages, this);
    this.annotations = new AnnotationRegistry(
      this,
      this.annotationLayer,
      this.registry,
    );
    this.sceneObjects = new SceneObjectRegistry(this, this.stages, this.registry);
    this.stages.attachSceneObjects(this.sceneObjects);
    this.selection = new SceneObjectSelection(this.sceneObjects, this);

    this.planeLayer = new PlaneLayer(this.stages, this);
    this.planes = new PlaneRegistry(this, this.planeLayer, this.registry);
    this.sections = new SectionRegistry(this, this.planes, this.sceneObjects);

    // The animator is driven by this manager's render loop (see tick) so its
    // pose updates and the rendered frame stay in phase.
    this.stageAnimator = new StageAnimator(this.stages, this.sceneObjects);

    this.history = new UndoStack();
    this.tools = new ToolManager({
      manager: this,
      stages: this.stages,
      annotations: this.annotations,
      sceneObjects: this.sceneObjects,
      selection: this.selection,
      planes: this.planes,
      sections: this.sections,
      history: this.history,
    });
    this.tools.attach(options.canvas);

    this.tick();
  }

  get cssDomElement(): HTMLElement {
    return this.css2dRenderer.domElement;
  }

  requestRender = (): void => {
    this.needsRender = true;
  };

  /**
   * Hold continuous (every-frame) rendering on. Tools like TransformControls
   * fire 'change' synchronously during pointer events, but the React event
   * loop / render pipeline can introduce noticeable latency in render-on-
   * demand mode. While held, every RAF tick re-renders. Call the returned
   * release fn to drop the hold; multiple concurrent holds are allowed.
   */
  beginContinuousRender(): () => void {
    this.continuousRenderHolds += 1;
    this.needsRender = true;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.continuousRenderHolds = Math.max(0, this.continuousRenderHolds - 1);
    };
  }

  resize(width: number, height: number): void {
    if (this.disposed || width <= 0 || height <= 0) return;
    this.viewportHeight = height;
    this.renderer.setSize(width, height, false);
    this.css2dRenderer.setSize(width, height);
    this.camera.resize(width, height);
    const dpr = this.renderer.getPixelRatio();
    applyResolutionToAll(width * dpr, height * dpr);
    this.bus.emit('resize', { width, height });
    this.requestRender();
  }

  setCameraMode(mode: CameraMode): void {
    if (this.camera.getMode() === mode) return;
    this.camera.setMode(mode);
    this.bus.emit('cameraModeChange', { mode });
    this.requestRender();
  }

  getCameraMode(): CameraMode {
    return this.camera.getMode();
  }

  fitToActiveStage(view?: NamedView, padding = 1.4): void {
    const box = this.stages.getActiveBoundingBox();
    if (box.isEmpty()) return;
    if (view) {
      this.camera.setView(view, box, padding);
    } else {
      this.camera.fitToBox(box, padding);
    }
    this.requestRender();
  }

  fitToBox(box: THREE.Box3, padding = 1.4): void {
    if (box.isEmpty()) return;
    this.camera.fitToBox(box, padding);
    this.requestRender();
  }

  zoomIn(): void {
    this.camera.dolly(1.2);
  }

  zoomOut(): void {
    this.camera.dolly(1 / 1.2);
  }

  resetView(): void {
    this.camera.reset();
    this.requestRender();
  }

  /** Update the WebGL scene background color (for theme switches). */
  setBackgroundColor(hex: string): void {
    this.background.setColor(hex);
    this.requestRender();
  }

  /**
   * Synchronously render the scene and return a PNG data URL of the canvas.
   * Used by the screenshot/annotate flow — `preserveDrawingBuffer` is off in
   * the renderer config, so we have to render-then-read on the same frame.
   */
  captureScreenshot(): string | null {
    if (this.disposed) return null;
    const camera = this.camera.activeCamera;
    this.renderer.render(this.scene, camera);
    try {
      return this.renderer.domElement.toDataURL('image/png');
    } catch (err) {
      console.warn('[SceneManager] screenshot capture failed', err);
      return null;
    }
  }

  private updateHandleScales(): boolean {
    let needsRender = false;
    const camera = this.camera.activeCamera;
    const fallbackOrtho =
      this.camera.orthographic.top - this.camera.orthographic.bottom;
    const list = this.annotations.list();
    for (const annotation of list) {
      for (const cp of annotation.controlPoints) {
        if ((cp as ControlPoint).tick) {
          if (
            (cp as ControlPoint).tick(
              camera,
              this.viewportHeight,
              Math.abs(fallbackOrtho) / 2,
            )
          ) {
            needsRender = true;
          }
        }
      }
    }
    return needsRender;
  }

  private tick = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    this.camera.update();

    // Drive the stage animation on the same clock we render with — a single
    // RAF keeps the interpolated pose and the rendered frame perfectly in
    // phase (no cross-RAF jitter). update() returns true on frames that moved
    // a mesh; an idle dwell returns false and skips the render.
    if (this.stageAnimator.isActive()) {
      if (this.stageAnimator.update(performance.now())) this.needsRender = true;
    }

    if (this.updateHandleScales()) this.needsRender = true;

    if (this.continuousRenderHolds > 0) this.needsRender = true;
    if (!this.needsRender) return;
    this.needsRender = false;

    const t0 = performance.now();
    const camera = this.camera.activeCamera;
    this.renderer.render(this.scene, camera);
    this.css2dRenderer.render(this.scene, camera);
    this.bus.emit('rendered', { renderTime: performance.now() - t0 });
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.tools.dispose();
    this.stageAnimator.dispose();
    this.history.dispose();
    this.sections.dispose();
    this.planes.dispose();
    this.planeLayer.dispose();
    this.selection.dispose();
    this.sceneObjects.dispose();
    this.annotations.dispose();
    this.annotationLayer.dispose();
    this.stages.dispose();
    this.lighting.dispose();
    this.camera.dispose();
    this.registry.disposeAll();
    this.renderer.dispose();
    this.bus.emit('disposed', undefined);
    this.bus.clear();
  }
}
