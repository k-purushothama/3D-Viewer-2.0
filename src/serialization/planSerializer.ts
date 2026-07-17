import * as THREE from 'three';
import { nanoid } from 'nanoid';
import type {
  SceneManager,
  SceneObject,
  MaterialPreset,
  SupportedExt,
} from '@/viewer';
import { SceneObject as SceneObjectClass } from '@/viewer';
import { buildMeshFromPayload } from '@/viewer/loaders/meshFactory';
import { Plane as PlaneClass } from '@/viewer/geometry/Plane';
import { Section as SectionClass } from '@/viewer/sections/Section';
import type { Collection } from '@/store/collectionsStore';
import type { ParsedGeometryPayload } from '@/viewer/loaders/types';
import type {
  Annotation,
  SerializedAnnotation,
} from '@/viewer/annotations/Annotation';
import { DistanceAnnotation } from '@/viewer/annotations/kinds/DistanceAnnotation';
import { AngleAnnotation } from '@/viewer/annotations/kinds/AngleAnnotation';
import { SplineAnnotation } from '@/viewer/annotations/kinds/SplineAnnotation';
import { NoteAnnotation } from '@/viewer/annotations/kinds/NoteAnnotation';

export const PLAN_VERSION = '1.0';

/* -------------------------------------------------------------- *
 *  Saved-file shape
 * -------------------------------------------------------------- */

export interface SavedPlanFile {
  version: typeof PLAN_VERSION;
  app: 'orthoplan-3d-viewer';
  createdAt: string;
  ui: {
    activeStageId: string;
    /** Optional camera snapshot — added in a forward-compatible way. Older
     *  files without this field still load; the loader falls back to a fit
     *  to the active stage when absent. */
    camera?: SavedCamera;
  };
  stages: SavedStage[];
  collections: SavedCollection[];
  sceneObjects: SavedSceneObject[];
  planes: SavedPlane[];
  sections: SavedSection[];
  /**
   * Distance / Angle / Spline / Note annotations. Stored as the same
   * `SerializedAnnotation` shape each kind already produces from its
   * `serialize()` method.
   */
  annotations: SerializedAnnotation[];
}

interface SavedCamera {
  mode: 'perspective' | 'orthographic';
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  /** Half-height of the orthographic frustum at save time. Only meaningful
   *  for the orthographic camera; ignored on perspective restore. */
  orthoHalfHeight: number;
}

interface SavedStage {
  id: string;
  label: string;
  protected: boolean;
  /** Display order in the stage switcher. */
  order: number;
  members: Array<{
    objectId: string;
    visible: boolean;
    position: [number, number, number];
    quaternion: [number, number, number, number];
    scale: [number, number, number];
  }>;
}

interface SavedCollection {
  id: string;
  name: string;
  stageId: string;
  order: number;
  visible: boolean;
}

interface SavedSceneObject {
  id: string;
  fileName: string;
  ext: string;
  stageId: string;
  collectionId: string;
  source: 'loaded' | 'primitive' | 'derived';
  triangleCount: number;
  color: number;
  preset: MaterialPreset;
  density: number;
  visible: boolean;
  opacity: number;
  /** Local transform of the mesh at save time (the world pose for stages
   *  that don't override it). Stage-specific overrides live on `stages[].members`. */
  transform: {
    position: [number, number, number];
    quaternion: [number, number, number, number];
    scale: [number, number, number];
  };
  geometry: {
    /** Base64 of Float32Array buffer. */
    positions: string;
    /** Base64 of Float32Array buffer. */
    normals?: string;
    /** Base64 of Uint32Array buffer (or Uint16Array stored as Uint32 for portability). */
    indices?: string;
    boundingBox: {
      min: [number, number, number];
      max: [number, number, number];
    };
  };
}

interface SavedPlane {
  id: string;
  stageId: string;
  label: string;
  point: [number, number, number];
  normal: [number, number, number];
  /** Independent extents (v2+). Older files only carry `size`. */
  width?: number;
  height?: number;
  size: number;
  visible: boolean;
}

interface SavedSection {
  id: string;
  stageId: string;
  planeId: string;
  side: 'positive' | 'negative';
  scope: 'stage' | { objectIds: string[] };
  enabled: boolean;
  offset: number;
}

/* -------------------------------------------------------------- *
 *  Buffer ↔ base64
 * -------------------------------------------------------------- */

function bufferToBase64(buf: ArrayBufferView): string {
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  // Chunk to avoid String.fromCharCode arg-limit on large arrays.
  const CHUNK = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(
      null,
      bytes.subarray(i, i + CHUNK) as unknown as number[],
    );
  }
  return btoa(bin);
}

function base64ToFloat32(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 4,
  );
}

function base64ToUint32(b64: string): Uint32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Uint32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 4,
  );
}

/* -------------------------------------------------------------- *
 *  SAVE
 * -------------------------------------------------------------- */

export function buildPlanSnapshot(
  manager: SceneManager,
  collections: Collection[],
): SavedPlanFile {
  return {
    version: PLAN_VERSION,
    app: 'orthoplan-3d-viewer',
    createdAt: new Date().toISOString(),
    ui: {
      activeStageId: manager.stages.getActiveId() ?? 'preOp',
      camera: serializeCamera(manager),
    },
    stages: serializeStages(manager),
    collections: collections.map(serializeCollection),
    sceneObjects: manager.sceneObjects.list().map(serializeSceneObject),
    planes: manager.planes.list().map(serializePlane),
    sections: manager.sections.list().map(serializeSection),
    annotations: manager.annotations.list().map((a: Annotation) => a.serialize()),
  };
}

function serializeCamera(manager: SceneManager): SavedCamera {
  const cam = manager.camera.activeCamera;
  const target = manager.camera.controls.target;
  return {
    mode: manager.camera.getMode(),
    position: [cam.position.x, cam.position.y, cam.position.z],
    target: [target.x, target.y, target.z],
    up: [cam.up.x, cam.up.y, cam.up.z],
    orthoHalfHeight: manager.camera.getOrthoHalfHeight(),
  };
}

function serializeStages(manager: SceneManager): SavedStage[] {
  return manager.stages.list().map((stage, idx) => ({
    id: stage.id,
    label: stage.label,
    protected: stage.protected,
    order: idx,
    members: stage.listMembers().map((m) => ({
      objectId: m.objectId,
      visible: m.visible,
      position: [...m.position] as [number, number, number],
      quaternion: [...m.quaternion] as [number, number, number, number],
      scale: [...m.scale] as [number, number, number],
    })),
  }));
}

function serializeCollection(c: Collection): SavedCollection {
  return {
    id: c.id,
    name: c.name,
    stageId: c.stageId,
    order: c.order,
    visible: c.visible,
  };
}

function serializeSceneObject(obj: SceneObject): SavedSceneObject {
  const geom = obj.mesh.geometry;
  const positions = (geom.getAttribute('position') as THREE.BufferAttribute)
    ?.array as Float32Array | undefined;
  const normals = (geom.getAttribute('normal') as THREE.BufferAttribute | null)
    ?.array as Float32Array | undefined;
  const indexAttr = geom.getIndex();
  const indices = indexAttr?.array;

  if (!positions) {
    throw new Error(
      `SceneObject "${obj.fileName}" has no position attribute — cannot serialize`,
    );
  }

  if (!geom.boundingBox) geom.computeBoundingBox();
  const bb = geom.boundingBox ?? new THREE.Box3();

  return {
    id: obj.id,
    fileName: obj.fileName,
    ext: obj.ext,
    stageId: obj.stageId,
    collectionId: obj.collectionId,
    source: obj.source,
    triangleCount: obj.triangleCount,
    color: obj.color,
    preset: obj.preset,
    density: obj.density,
    visible: obj.visible,
    opacity: obj.opacity,
    transform: {
      position: [obj.mesh.position.x, obj.mesh.position.y, obj.mesh.position.z],
      quaternion: [
        obj.mesh.quaternion.x,
        obj.mesh.quaternion.y,
        obj.mesh.quaternion.z,
        obj.mesh.quaternion.w,
      ],
      scale: [obj.mesh.scale.x, obj.mesh.scale.y, obj.mesh.scale.z],
    },
    geometry: {
      positions: bufferToBase64(
        positions instanceof Float32Array
          ? positions
          : new Float32Array(positions),
      ),
      normals:
        normals && normals.length === positions.length
          ? bufferToBase64(
              normals instanceof Float32Array
                ? normals
                : new Float32Array(normals),
            )
          : undefined,
      indices: indices
        ? bufferToBase64(
            indices instanceof Uint32Array
              ? indices
              : new Uint32Array(indices),
          )
        : undefined,
      boundingBox: {
        min: [bb.min.x, bb.min.y, bb.min.z],
        max: [bb.max.x, bb.max.y, bb.max.z],
      },
    },
  };
}

function serializePlane(p: PlaneClass): SavedPlane {
  return p.serialize();
}

function serializeSection(s: SectionClass): SavedSection {
  return {
    id: s.id,
    stageId: s.stageId,
    planeId: s.planeId,
    side: s.side,
    scope: s.scope === 'stage' ? 'stage' : { objectIds: [...s.scope.objectIds] },
    enabled: s.enabled,
    offset: s.offset,
  };
}

/** Trigger a download of the JSON. */
export function downloadPlanFile(snapshot: SavedPlanFile, filename?: string): void {
  const json = JSON.stringify(snapshot);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename ?? `orthoplan-${shortDate()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after a tick so the browser has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function shortDate(): string {
  return new Date().toISOString().replace(/[:T.]/g, '-').replace(/Z$/, '');
}

/* -------------------------------------------------------------- *
 *  LOAD
 * -------------------------------------------------------------- */

export interface LoadResult {
  ok: boolean;
  error?: string;
  /** Counts loaded — used to display a confirmation toast. */
  counts: {
    objects: number;
    planes: number;
    sections: number;
    stages: number;
    annotations: number;
  };
}

export async function loadPlanFromText(
  text: string,
  manager: SceneManager,
  collectionsApi: {
    /** Replace the entire collections store with this list. */
    replaceAll: (next: Collection[]) => void;
    /** Optional progress callback for surfacing a UI loader. Fraction is 0..1. */
    onProgress?: (stage: string, fraction: number) => void;
  },
): Promise<LoadResult> {
  const progress = collectionsApi.onProgress ?? (() => {});
  let parsed: SavedPlanFile;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return errResult(
      `Couldn't parse JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!parsed || parsed.app !== 'orthoplan-3d-viewer') {
    return errResult('Not an OrthoPlan planning file.');
  }
  if (parsed.version !== PLAN_VERSION) {
    return errResult(
      `Unsupported file version "${parsed.version}". Expected ${PLAN_VERSION}.`,
    );
  }

  progress('Clearing current scene', 0.15);
  // ---- Tear down current state ----
  manager.sections.clear();
  manager.annotations.clear();
  manager.planes.clear();
  manager.sceneObjects.clear();
  // Drop transient (session-only) visibility overrides — a loaded case must
  // show exactly its saved per-stage configuration.
  manager.stages.clearSessionVisibility();
  // Restore every stage's membership exactly as saved — suppress Pre-Op ↔
  // Post-Op mirroring for the duration of the load (re-enabled in finally).
  manager.stages.setSyncSuppressed(true);
  // Drop non-protected stages. Members on protected stages are wiped
  // implicitly via SceneObjects clearing (memberships were tied to objectIds).
  for (const stage of manager.stages.list()) {
    if (!stage.protected) manager.stages.removeStage(stage.id);
  }

  // ---- Restore stages ----
  // Order by saved 'order' field. Protected stages already exist (preOp/postOp);
  // non-protected need creation. Members are written after objects are restored.
  const ordered = parsed.stages.slice().sort((a, b) => a.order - b.order);
  for (const s of ordered) {
    if (!manager.stages.getStage(s.id)) {
      manager.stages.createStage({
        id: s.id,
        label: s.label,
        protected: s.protected,
      });
    } else {
      manager.stages.renameStage(s.id, s.label);
    }
  }
  // Reorder to match saved order: bubble each stage to its position.
  for (let i = 0; i < ordered.length; i++) {
    const wantId = ordered[i]!.id;
    const cur = manager.stages.listIds().indexOf(wantId);
    if (cur >= 0 && cur !== i) manager.stages.reorder(cur, i);
  }

  // ---- Restore collections ----
  progress('Restoring collections', 0.2);
  collectionsApi.replaceAll(parsed.collections.map((c) => ({ ...c })));

  // ---- Restore scene objects + their stage memberships ----
  const totalObjects = parsed.sceneObjects.length;
  for (let i = 0; i < totalObjects; i++) {
    const so = parsed.sceneObjects[i]!;
    progress(
      `Restoring objects (${i + 1} of ${totalObjects}) — ${so.fileName}`,
      0.2 + 0.6 * ((i + 1) / Math.max(totalObjects, 1)),
    );
    try {
      restoreSceneObject(so, manager, parsed.stages);
    } catch (err) {
      console.error('[planSerializer] failed to restore object', so.id, err);
    }
    // Yield to the event loop so the loader UI gets a chance to repaint.
    if (i % 2 === 1) {
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  // ---- Restore planes ----
  progress('Restoring planes', 0.85);
  for (const p of parsed.planes) {
    try {
      restorePlane(p, manager);
    } catch (err) {
      console.error('[planSerializer] failed to restore plane', p.id, err);
    }
  }

  // ---- Restore sections ----
  progress('Restoring sections', 0.9);
  for (const sec of parsed.sections) {
    try {
      restoreSection(sec, manager);
    } catch (err) {
      console.error('[planSerializer] failed to restore section', sec.id, err);
    }
  }

  // ---- Restore annotations (Distance / Angle / Spline / Note) ----
  progress('Restoring annotations', 0.95);
  const savedAnnotations = parsed.annotations ?? [];
  for (const ann of savedAnnotations) {
    try {
      restoreAnnotation(ann, manager);
    } catch (err) {
      console.error('[planSerializer] failed to restore annotation', ann.id, err);
    }
  }
  progress('Finalizing', 1);

  // Restore complete — resume Pre-Op ↔ Post-Op mirroring for live edits.
  manager.stages.setSyncSuppressed(false);

  // ---- Activate the saved active stage ----
  const wantedActive = parsed.ui.activeStageId;
  if (manager.stages.getStage(wantedActive)) {
    manager.stages.setActive(wantedActive);
  }

  // Restore the camera pose if the save file carries one (added after the
  // initial release). Falling back to fitToActiveStage matches the v1.0
  // behaviour so older planning files still land somewhere sensible.
  const savedCam = parsed.ui.camera;
  if (savedCam) {
    restoreCamera(savedCam, manager);
  } else {
    manager.fitToActiveStage('front', 1.4);
  }

  return {
    ok: true,
    counts: {
      objects: parsed.sceneObjects.length,
      planes: parsed.planes.length,
      sections: parsed.sections.length,
      stages: parsed.stages.length,
      annotations: savedAnnotations.length,
    },
  };
}

function errResult(message: string): LoadResult {
  return {
    ok: false,
    error: message,
    counts: { objects: 0, planes: 0, sections: 0, stages: 0, annotations: 0 },
  };
}

function restoreSceneObject(
  saved: SavedSceneObject,
  manager: SceneManager,
  savedStages: SavedStage[],
): void {
  const positions = base64ToFloat32(saved.geometry.positions);
  const normals = saved.geometry.normals
    ? base64ToFloat32(saved.geometry.normals)
    : null;
  const indices = saved.geometry.indices
    ? base64ToUint32(saved.geometry.indices)
    : null;

  const payload: ParsedGeometryPayload = {
    positions,
    normals,
    indices,
    uvs: null,
    triangleCount: saved.triangleCount,
    boundingBox: {
      min: saved.geometry.boundingBox.min,
      max: saved.geometry.boundingBox.max,
    },
    partName: saved.fileName,
    fileName: saved.fileName,
  };

  const mesh = buildMeshFromPayload(payload, saved.color, manager.registry);
  // Apply saved local transform.
  mesh.position.fromArray(saved.transform.position);
  mesh.quaternion.fromArray(saved.transform.quaternion);
  mesh.scale.fromArray(saved.transform.scale);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  const obj = new SceneObjectClass({
    id: saved.id,
    fileName: saved.fileName,
    ext: saved.ext as SupportedExt,
    mesh,
    stageId: saved.stageId,
    collectionId: saved.collectionId,
    triangleCount: saved.triangleCount,
    initialColor: saved.color,
    initialPreset: saved.preset,
    onMutate: manager.sceneObjects.onObjectMutate,
    source: saved.source,
  });

  // Determine which stages reference this object so we add it as a member of
  // exactly those stages. Always pass the explicit list (even when empty) so a
  // faithful round-trip never re-introduces memberships that were removed in
  // Stage Settings before saving.
  const stageIdsWithMember = savedStages
    .filter((s) => s.members.some((m) => m.objectId === saved.id))
    .map((s) => s.id);
  manager.sceneObjects.add(obj, stageIdsWithMember);

  // Apply saved per-stage member transforms + visibility.
  for (const s of savedStages) {
    const m = s.members.find((mm) => mm.objectId === saved.id);
    if (!m) continue;
    const stage = manager.stages.getStage(s.id);
    if (!stage) continue;
    stage.updateMember(saved.id, {
      visible: m.visible,
      position: [...m.position] as [number, number, number],
      quaternion: [...m.quaternion] as [number, number, number, number],
      scale: [...m.scale] as [number, number, number],
    });
  }

  // Restore non-default UI properties.
  if (saved.opacity !== 1) obj.setOpacity(saved.opacity);
  if (saved.visible === false) obj.setVisible(false);
  if (typeof saved.density === 'number' && saved.preset === 'custom') {
    obj.setDensity(saved.density);
  }

  // Re-apply the active stage's config so the new mesh adopts the saved pose.
  const activeId = manager.stages.getActiveId();
  if (activeId) manager.stages.applyStage(activeId);
}

function restorePlane(saved: SavedPlane, manager: SceneManager): void {
  const resolution = new THREE.Vector2();
  manager.renderer.getSize(resolution);
  const point = new THREE.Vector3(...saved.point);
  const normal = new THREE.Vector3(...saved.normal);
  // Back-compat: pre-v2 files only stored a single square `size`.
  const width = saved.width ?? saved.size;
  const height = saved.height ?? saved.size;
  const span = Math.max(width, height);

  // Use the two-points-normal origin form so we don't need three saved points.
  const orth =
    Math.abs(normal.x) < 0.9
      ? new THREE.Vector3(1, 0, 0)
      : new THREE.Vector3(0, 1, 0);
  const t = orth
    .clone()
    .sub(normal.clone().multiplyScalar(orth.dot(normal)))
    .normalize()
    .multiplyScalar(span * 0.25);
  const p1 = point.clone().add(t);
  const p2 = point.clone().sub(t);

  const plane = new PlaneClass({
    id: saved.id,
    stageId: saved.stageId,
    label: saved.label,
    origin: { kind: 'two-points-normal', p1, p2, normal: normal.clone() },
    width,
    height,
    resolution,
    disposal: manager.registry,
  });
  if (!saved.visible) plane.setVisible(false);
  manager.planes.add(plane);
}

/**
 * Rebuild a Distance / Angle / Spline / Note annotation from its serialized
 * form. Each kind has different constructor requirements (resolution, camera
 * controller, closed flag, bubble anchor), so we dispatch by `kind`.
 */
function restoreAnnotation(saved: SerializedAnnotation, manager: SceneManager): void {
  const resolution = new THREE.Vector2();
  manager.renderer.getSize(resolution);
  const disposal = manager.registry;

  const points = saved.points.map((p) => ({
    position: new THREE.Vector3(p.position[0], p.position[1], p.position[2]),
    normal: p.normal
      ? new THREE.Vector3(p.normal[0], p.normal[1], p.normal[2])
      : null,
    sceneObjectId: p.sceneObjectId,
  }));

  let annotation: Annotation | null = null;

  if (saved.kind === 'distance') {
    if (points.length !== 2) return;
    annotation = new DistanceAnnotation({
      id: saved.id,
      kind: 'distance',
      stageId: saved.stageId,
      label: saved.label,
      createdAt: saved.createdAt,
      points,
      resolution,
      disposal,
    });
  } else if (saved.kind === 'angle') {
    if (points.length !== 3) return;
    annotation = new AngleAnnotation({
      id: saved.id,
      kind: 'angle',
      stageId: saved.stageId,
      label: saved.label,
      createdAt: saved.createdAt,
      points,
      resolution,
      disposal,
      cameraController: manager.camera,
    });
  } else if (saved.kind === 'spline') {
    if (points.length < 2) return;
    const closed = Boolean((saved.extras as { closed?: boolean })?.closed);
    annotation = new SplineAnnotation({
      id: saved.id,
      kind: 'spline',
      stageId: saved.stageId,
      label: saved.label,
      createdAt: saved.createdAt,
      points,
      closed,
      resolution,
      disposal,
    });
  } else if (saved.kind === 'note3d') {
    // Note serialized form: points[0] = pin, points[1] = bubble anchor.
    if (points.length < 1) return;
    const pin = points[0]!;
    const bubble = points[1] ?? null;
    const text = (saved.extras as { text?: string })?.text ?? '';
    annotation = new NoteAnnotation({
      id: saved.id,
      kind: 'note3d',
      stageId: saved.stageId,
      label: saved.label,
      createdAt: saved.createdAt,
      position: pin.position,
      normal: pin.normal,
      sceneObjectId: pin.sceneObjectId,
      text,
      bubblePosition: bubble ? bubble.position : undefined,
      resolution,
      disposal,
    });
  }

  if (annotation) manager.annotations.add(annotation);
}

function restoreCamera(saved: SavedCamera, manager: SceneManager): void {
  if (manager.camera.getMode() !== saved.mode) {
    manager.setCameraMode(saved.mode);
  }
  const cam = manager.camera.activeCamera;
  cam.position.fromArray(saved.position);
  cam.up.fromArray(saved.up);
  manager.camera.controls.target.fromArray(saved.target);
  cam.lookAt(manager.camera.controls.target);
  if (saved.mode === 'orthographic') {
    manager.camera.setOrthoHalfHeight(saved.orthoHalfHeight);
  }
  manager.camera.update();
  manager.requestRender();
}

function restoreSection(saved: SavedSection, manager: SceneManager): void {
  const section = new SectionClass({
    id: saved.id,
    stageId: saved.stageId,
    planeId: saved.planeId,
    side: saved.side,
    scope: saved.scope === 'stage' ? 'stage' : { objectIds: [...saved.scope.objectIds] },
    enabled: saved.enabled,
    offset: saved.offset,
  });
  manager.sections.add(section);
}

/* -------------------------------------------------------------- *
 *  Misc
 * -------------------------------------------------------------- */

/** Used as a tiebreaker for new ids if a save file collides with a runtime id. */
export function freshId(): string {
  return nanoid(10);
}
