// Side-effect: monkey-patch BufferGeometry/Mesh prototypes for BVH support.
import './raycast/bvh';

// ---------- Core engine ----------
export { SceneManager } from './core/SceneManager';
export { CameraController } from './core/CameraController';
export { DisposalRegistry } from './core/DisposalRegistry';
export { EventBus } from './core/EventBus';
export type {
  ViewerEvents,
  ViewerOptions,
  CameraMode,
  NamedView,
  StageInit,
} from './core/types';

export { Stage } from './stages/Stage';
export type { StageInit as StageDataInit } from './stages/Stage';
export type { StageMember } from './stages/StageMember';
export { StageRegistry } from './stages/StageRegistry';
export { StageAnimator } from './stages/StageAnimator';
export type { AnimationProgress, AnimationState } from './stages/StageAnimator';

// ---------- Loaders + objects ----------
export { SceneObject } from './scene/SceneObject';
export { SceneObjectRegistry } from './scene/SceneObjectRegistry';
export type { SceneObjectRegistryEvents } from './scene/SceneObjectRegistry';

export { LoaderService } from './loaders/LoaderService';
export type { LoadFilesOptions } from './loaders/LoaderService';
export type {
  ParsedGeometryPayload,
  ParsedMultiPayload,
  SupportedExt,
  LoadOutcome,
  LoadError,
  LoadOk,
  LoadErrorCode,
} from './loaders/types';
export {
  PALETTE,
  nextColor,
  hexString,
  parseHexString,
} from './loaders/colorPalette';
export {
  SUPPORTED_EXTENSIONS,
  SUPPORTED_ACCEPT,
  MAX_FILE_SIZE_BYTES,
  detectExtension,
  isSupported,
  validateFile,
} from './loaders/fileTypes';
export {
  MATERIAL_PRESETS,
  MATERIAL_PRESET_LIST,
  applyMaterialPreset,
} from './loaders/materials';
export type {
  MaterialPreset,
  MaterialPresetSpec,
} from './loaders/materials';

// ---------- Annotations ----------
export { Annotation } from './annotations/Annotation';
export type {
  AnnotationKind,
  AnnotationInit,
  SerializedAnnotation,
} from './annotations/Annotation';
export { AnnotationLayer } from './annotations/AnnotationLayer';
export { AnnotationRegistry } from './annotations/AnnotationRegistry';
export type { AnnotationRegistryEvents } from './annotations/AnnotationRegistry';
export { ControlPoint } from './annotations/handles/ControlPoint';
export { HandleDragController } from './annotations/handles/HandleDragController';
export { DistanceAnnotation } from './annotations/kinds/DistanceAnnotation';
export { AngleAnnotation } from './annotations/kinds/AngleAnnotation';
export { SplineAnnotation } from './annotations/kinds/SplineAnnotation';
export { NoteAnnotation } from './annotations/kinds/NoteAnnotation';

// ---------- Selection ----------
export { SceneObjectSelection } from './selection/SceneObjectSelection';
export type { SceneObjectSelectionEvents } from './selection/SceneObjectSelection';

// ---------- Geometry (planes) ----------
export { Plane } from './geometry/Plane';
export type {
  PlaneInit,
  PlaneOrigin,
  PlaneTemplate,
  SerializedPlane,
} from './geometry/Plane';
export { PlaneLayer } from './geometry/PlaneLayer';
export { PlaneRegistry } from './geometry/PlaneRegistry';
export type { PlaneRegistryEvents } from './geometry/PlaneRegistry';
export {
  planeFromThreePoints,
  planeFromTwoPointsAndNormal,
  planeFromTemplate,
} from './geometry/PlaneFactory';
export {
  reflectionMatrix,
  flipWinding,
  normalFromThreePoints,
  centroid,
  boxDiagonal,
} from './geometry/planeMath';

// ---------- Sections ----------
export { Section } from './sections/Section';
export type {
  SectionInit,
  SectionScope,
  SectionSide,
} from './sections/Section';
export { SectionRegistry } from './sections/SectionRegistry';
export type { SectionRegistryEvents } from './sections/SectionRegistry';

// ---------- Primitives ----------
export type {
  PrimitiveKind,
  PrimitiveParams,
  SphereParams,
  BoxParams,
  CylinderParams,
  ConeParams,
  TorusParams,
  CapsuleParams,
} from './primitives/PrimitiveKind';
export {
  PRIMITIVE_DEFAULTS,
  PRIMITIVE_LABELS,
  clampPrimitiveParams,
} from './primitives/PrimitiveKind';
export {
  buildPrimitiveGeometry,
  triangleCountFor,
  primitiveBadge,
} from './primitives/PrimitiveDefs';
export { PrimitiveSceneObject } from './primitives/PrimitiveSceneObject';
export { PrimitiveFactory } from './primitives/PrimitiveFactory';

// ---------- CSG ----------
export { CSGService, geometryToPayload } from './csg/CSGService';
export type {
  BooleanOp,
  BooleanRequest,
  BooleanResult,
  BooleanResultOk,
  BooleanResultErr,
  CSGApi,
} from './csg/csgApi';

// ---------- Tools ----------
export type { Tool, ToolId, ToolContext, ToolEvents } from './tools/Tool';
export { ToolManager } from './tools/ToolManager';
export { MeasurementTool } from './tools/MeasurementTool';
export { DistanceTool } from './tools/DistanceTool';
export { AngleTool } from './tools/AngleTool';
export { SplineTool } from './tools/SplineTool';
export { Note3DTool } from './tools/Note3DTool';
export { TransformTool } from './tools/TransformTool';
export type {
  TransformMode,
  TransformSpace,
  TransformToolEvents,
} from './tools/TransformTool';
export { PlaneTool } from './tools/PlaneTool';
export type { PlaneSubMode, PlaneToolEvents } from './tools/PlaneTool';
export { MirrorTool } from './tools/MirrorTool';
export type { MirrorMode, MirrorToolEvents } from './tools/MirrorTool';
export { SectionTool } from './tools/SectionTool';
export type { SectionToolEvents } from './tools/SectionTool';
export { CutTool } from './tools/CutTool';
export type {
  CutToolEvents,
  CutToolState,
  CutSide,
  CutMode,
  CutBetweenStrategy,
} from './tools/CutTool';
export { BooleanTool } from './tools/BooleanTool';
export type {
  BooleanStep,
  BooleanToolState,
  BooleanToolEvents,
  ResultMode,
} from './tools/BooleanTool';

// ---------- History ----------
export { UndoStack } from './history/UndoStack';
export type { Command } from './history/UndoStack';

// ---------- React glue ----------
export { Viewport as ViewerCanvas } from './react/Viewport';
export { useSceneObjects, useSceneObject } from './react/useSceneObjects';
export { useAnnotations, useAnnotation } from './react/useAnnotations';
export { usePlanes } from './react/usePlanes';
export { useSections } from './react/useSections';
export { useSelectedObjectId } from './react/useSelectedObject';
export { useStages } from './react/useStages';
export type { StageSnapshot } from './react/useStages';
export { useStageAnimation } from './react/useStageAnimation';
