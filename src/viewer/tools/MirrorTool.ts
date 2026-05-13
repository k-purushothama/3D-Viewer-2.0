import * as THREE from 'three';
import { nanoid } from 'nanoid';
import type { Tool, ToolContext, ToolId } from './Tool';
import type { Command } from '../history/UndoStack';
import { reflectionMatrix, flipWinding } from '../geometry/planeMath';
import { SceneObject } from '../scene/SceneObject';

export type MirrorMode = 'replace' | 'duplicate';

export interface MirrorToolEvents {
  state: {
    selectedObjectId: string | null;
    selectedPlaneId: string | null;
    mode: MirrorMode;
    canApply: boolean;
    previewVisible: boolean;
  };
}

const PREVIEW_COLOR = 0xf37021;

/**
 * Mirror the selected SceneObject about a chosen plane.
 *
 * The "ghost preview" is a clone of the selected mesh with an accent overlay
 * material, showing where the result would land. Apply commits via Replace
 * (mutates the original) or Duplicate (creates a new SceneObject).
 */
export class MirrorTool implements Tool {
  readonly id: ToolId = 'mirror';

  private ctx!: ToolContext;
  // Duplicate is the safer / less destructive default — the user has to opt
  // in to "Replace" to mutate the original mesh's geometry.
  private mode: MirrorMode = 'duplicate';
  private selectedPlaneId: string | null = null;
  private ghost: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  > | null = null;
  private listeners = new Set<(s: MirrorToolEvents['state']) => void>();
  private offSelectionChange: (() => void) | null = null;
  private offPlaneChange: (() => void) | null = null;
  private offPlaneSelected: (() => void) | null = null;

  activate(ctx: ToolContext): void {
    this.ctx = ctx;
    this.selectedPlaneId = ctx.planes.getSelectedId();
    this.refreshGhost();
    this.offSelectionChange = ctx.selection.bus.on('changed', () => {
      this.refreshGhost();
      this.notify();
    });
    this.offPlaneChange = ctx.planes.bus.on('changed', () => {
      this.refreshGhost();
    });
    // Auto-pick when the user clicks a plane in the viewport.
    this.offPlaneSelected = ctx.planes.bus.on('selected', (e) => {
      if (e.id) this.setPlane(e.id);
    });
    this.notify();
  }

  deactivate(): void {
    this.offSelectionChange?.();
    this.offPlaneChange?.();
    this.offPlaneSelected?.();
    this.offSelectionChange = null;
    this.offPlaneChange = null;
    this.offPlaneSelected = null;
    this.removeGhost();
    this.notify();
  }

  setPlane(planeId: string | null): void {
    this.selectedPlaneId = planeId;
    this.refreshGhost();
    this.notify();
  }

  setMode(mode: MirrorMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.notify();
  }

  apply(): boolean {
    const obj = this.ctx.selection.get();
    if (!obj) return false;
    const planeId = this.selectedPlaneId;
    const plane = planeId ? this.ctx.planes.get(planeId) : null;
    if (!plane) return false;

    const matrix = reflectionMatrix(plane.point, plane.normal);
    const ctx = this.ctx;

    if (this.mode === 'replace') {
      const beforePos = obj.mesh.position.clone();
      const beforeQuat = obj.mesh.quaternion.clone();
      const beforeScale = obj.mesh.scale.clone();
      const beforeIndex = cloneIndex(obj.mesh.geometry);
      const objId = obj.id;

      applyReflection(obj.mesh, matrix);

      const cmd: Command = {
        label: 'Mirror (replace)',
        do: () => {
          const live = ctx.sceneObjects.get(objId);
          if (!live) return;
          applyReflection(live.mesh, matrix);
          ctx.manager.requestRender();
        },
        undo: () => {
          const live = ctx.sceneObjects.get(objId);
          if (!live) return;
          live.mesh.position.copy(beforePos);
          live.mesh.quaternion.copy(beforeQuat);
          live.mesh.scale.copy(beforeScale);
          live.mesh.matrixAutoUpdate = false;
          live.mesh.updateMatrix();
          if (beforeIndex) restoreIndex(live.mesh.geometry, beforeIndex);
          live.mesh.geometry.computeVertexNormals();
          ctx.manager.requestRender();
        },
      };
      ctx.history.recordApplied(cmd);
      ctx.selection.refresh();
      ctx.manager.requestRender();
      this.removeGhost();
      return true;
    }

    // Duplicate mode — clone geometry + material.
    const dup = this.duplicateMirrored(obj, matrix);
    if (!dup) return false;

    // Snapshot source's per-stage member transforms BEFORE adding the
    // duplicate. We need to seed each stage's new member with the source's
    // pose so that applyStage doesn't reset the duplicate to world origin
    // (the geometry is already pre-reflected, so identity would put it in
    // the wrong place visually).
    interface Seed {
      stageId: string;
      seed: {
        visible: boolean;
        position: [number, number, number];
        quaternion: [number, number, number, number];
        scale: [number, number, number];
      };
    }
    const seeds: Seed[] = [];
    for (const stage of ctx.stages.list()) {
      const m = stage.getMember(obj.id);
      if (!m) continue;
      seeds.push({
        stageId: stage.id,
        seed: {
          visible: m.visible,
          position: [...m.position] as [number, number, number],
          quaternion: [...m.quaternion] as [number, number, number, number],
          scale: [...m.scale] as [number, number, number],
        },
      });
    }

    // Add with no auto-membership so we control every membership write.
    ctx.sceneObjects.add(dup, []);

    // Replay source memberships with the captured transforms.
    for (const { stageId, seed } of seeds) {
      const stage = ctx.stages.getStage(stageId);
      if (!stage) continue;
      if (stage.hasMember(dup.id)) {
        stage.updateMember(dup.id, seed);
      } else {
        ctx.stages.addObjectToStage(stageId, dup.id, seed);
      }
    }
    const activeId = ctx.stages.getActiveId();
    if (activeId) ctx.stages.applyStage(activeId);

    ctx.selection.select(dup.id);

    const dupId = dup.id;
    const cmd: Command = {
      label: 'Mirror (duplicate)',
      do: () => {
        if (!ctx.sceneObjects.get(dupId)) {
          // Rebuild — geometry buffers were transferred to GPU; for v1 we
          // keep a single-shot do() that simply re-adds nothing. Redo of a
          // mirror duplicate is not supported.
          console.warn('[Mirror] Redo of duplicate not supported');
        }
      },
      undo: () => {
        ctx.sceneObjects.remove(dupId);
      },
    };
    ctx.history.recordApplied(cmd);
    this.removeGhost();
    return true;
  }

  onState(fn: (s: MirrorToolEvents['state']) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getState(): MirrorToolEvents['state'] {
    return {
      selectedObjectId: this.ctx?.selection.getId() ?? null,
      selectedPlaneId: this.selectedPlaneId,
      mode: this.mode,
      canApply: !!this.selectedPlaneId && !!this.ctx?.selection.get(),
      previewVisible: this.ghost !== null,
    };
  }

  // ---- Tool interface ----
  onPointerMove(_e: PointerEvent): boolean {
    return false;
  }
  onClick(_e: PointerEvent): boolean {
    return false;
  }
  onPointerUp(_e: PointerEvent): boolean {
    return false;
  }
  onDoubleClick(_e: PointerEvent): boolean {
    return false;
  }
  onKeyDown(e: KeyboardEvent): boolean {
    if (e.key === 'Enter') {
      return this.apply();
    }
    return false;
  }

  // ---- Internals ----
  private notify(): void {
    const state: MirrorToolEvents['state'] = {
      selectedObjectId: this.ctx.selection.getId(),
      selectedPlaneId: this.selectedPlaneId,
      mode: this.mode,
      canApply: !!this.selectedPlaneId && !!this.ctx.selection.get(),
      previewVisible: this.ghost !== null,
    };
    for (const fn of this.listeners) fn(state);
  }

  private refreshGhost(): void {
    this.removeGhost();
    const obj = this.ctx.selection.get();
    if (!obj || !this.selectedPlaneId) return;
    const plane = this.ctx.planes.get(this.selectedPlaneId);
    if (!plane) return;

    const ghostMat = this.ctx.manager.registry.track(
      new THREE.MeshBasicMaterial({
        color: PREVIEW_COLOR,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    this.ghost = new THREE.Mesh(obj.mesh.geometry, ghostMat);
    this.ghost.userData.toolRaycast = 'skip';
    this.ghost.renderOrder = 7;
    // Apply original mesh's transform first, then reflection.
    this.ghost.position.copy(obj.mesh.position);
    this.ghost.quaternion.copy(obj.mesh.quaternion);
    this.ghost.scale.copy(obj.mesh.scale);
    const matrix = reflectionMatrix(plane.point, plane.normal);
    this.ghost.applyMatrix4(matrix);
    this.ghost.matrixAutoUpdate = false;
    this.ghost.updateMatrix();
    // Parent under the shared worldRoot — old Stage.add(...) API was removed
    // in the shared-pool stage refactor and threw at runtime here, which
    // broke the React panel's plane-select reflection (notify() never ran).
    this.ctx.stages.worldRoot.add(this.ghost);
    this.ctx.manager.requestRender();
  }

  private removeGhost(): void {
    if (!this.ghost) return;
    // Material is registered with the disposal registry — it'll get cleaned
    // up at SceneManager teardown. Just remove from scene.
    this.ghost.removeFromParent();
    this.ghost = null;
    this.ctx.manager.requestRender();
  }

  private duplicateMirrored(
    src: SceneObject,
    matrix: THREE.Matrix4,
  ): SceneObject | null {
    const ctx = this.ctx;
    // Clone geometry so the duplicate has its own buffer (otherwise BVH
    // computations and future cuts collide).
    const geometry = src.mesh.geometry.clone();
    geometry.applyMatrix4(matrix);
    flipWinding(geometry);
    if (typeof geometry.computeBoundsTree === 'function') {
      try {
        geometry.computeBoundsTree();
      } catch {
        /* noop */
      }
    }
    ctx.manager.registry.track(geometry);

    // Clone material so opacity/color edits stay independent.
    const srcMat = src.mesh.material;
    const newMat = ctx.manager.registry.track(srcMat.clone());
    // Slight hue shift so the duplicate is visually distinct.
    const hsl = { h: 0, s: 0, l: 0 };
    newMat.color.getHSL(hsl);
    newMat.color.setHSL((hsl.h + 0.08) % 1, hsl.s, hsl.l);
    newMat.side = THREE.DoubleSide;

    const mesh = new THREE.Mesh(geometry, newMat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    // Inherit the original's TRS so applyMatrix4 above lands the duplicate in
    // the reflected location.
    mesh.position.copy(src.mesh.position);
    mesh.quaternion.copy(src.mesh.quaternion);
    mesh.scale.copy(src.mesh.scale);
    mesh.updateMatrix();

    const newObject = new SceneObject({
      id: nanoid(10),
      fileName: `${src.fileName} (mirrored)`,
      ext: src.ext,
      mesh,
      stageId: src.stageId,
      collectionId: src.collectionId,
      triangleCount: src.triangleCount,
      initialColor: newMat.color.getHex(),
      initialPreset: src.preset,
      onMutate: ctx.sceneObjects.onObjectMutate,
    });
    return newObject;
  }
}

function applyReflection(mesh: THREE.Mesh, matrix: THREE.Matrix4): void {
  // Reflect the mesh's existing transform.
  mesh.matrixAutoUpdate = false;
  mesh.matrix.premultiply(matrix);
  mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
  mesh.updateMatrix();
  flipWinding(mesh.geometry);
}

function cloneIndex(geom: THREE.BufferGeometry): Uint32Array | Uint16Array | null {
  if (!geom.index) return null;
  const arr = geom.index.array;
  if (arr instanceof Uint32Array) return new Uint32Array(arr);
  return new Uint16Array(arr as Uint16Array);
}

function restoreIndex(
  geom: THREE.BufferGeometry,
  before: Uint32Array | Uint16Array,
): void {
  if (!geom.index) return;
  const arr = geom.index.array as Uint32Array | Uint16Array;
  for (let i = 0; i < arr.length; i++) arr[i] = before[i]!;
  geom.index.needsUpdate = true;
}
