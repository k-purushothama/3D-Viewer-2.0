import * as THREE from 'three';
import type { SupportedExt } from '../loaders/types';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import {
  MATERIAL_PRESETS,
  applyDensity,
  applyMaterialPreset,
  type MaterialPreset,
} from '../loaders/materials';

export type SceneObjectSource = 'loaded' | 'primitive' | 'derived';

export interface SceneObjectInit {
  id: string;
  fileName: string;
  ext: SupportedExt;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  stageId: string;
  collectionId: string;
  triangleCount: number;
  initialColor: number;
  initialPreset?: MaterialPreset;
  /** Where this object came from. Defaults to 'loaded' for back-compat with file imports. */
  source?: SceneObjectSource;
  /** Notifies the registry that visibility/opacity/color/material changed. */
  onMutate: (id: string) => void;
}

/**
 * Bundles a loaded mesh with its display state. All mutations route through
 * setters that emit a change up to the registry — the React layer reads from
 * the registry, not from this object's getters directly (except inside its
 * keyed row, which subscribes per-id).
 */
export class SceneObject {
  readonly id: string;
  readonly source: SceneObjectSource;
  /** Mutable display name — re-rendered by the sidebar. */
  protected _fileName: string;
  readonly ext: SupportedExt;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

  protected _triangleCount: number;
  private _stageId: string;
  private _collectionId: string;
  private _visible = true;
  private _opacity = 1.0;
  private _color: number;
  private _preset: MaterialPreset;
  /** 0..1 — only meaningful when preset='custom'. Drives roughness/metalness. */
  private _density = 0.5;
  protected onMutate: (id: string) => void;

  constructor(init: SceneObjectInit) {
    this.id = init.id;
    this._fileName = init.fileName;
    this.ext = init.ext;
    this.mesh = init.mesh;
    this._triangleCount = init.triangleCount;
    this._stageId = init.stageId;
    this._collectionId = init.collectionId;
    this._color = init.initialColor;
    this._preset = init.initialPreset ?? 'default';
    this.source = init.source ?? 'loaded';
    this.onMutate = init.onMutate;

    this.mesh.userData.sceneObjectId = this.id;
    this.mesh.material.color.setHex(this._color);
    applyMaterialPreset(this.mesh.material, this._preset);
  }

  get fileName(): string {
    return this._fileName;
  }

  setFileName(value: string): void {
    const trimmed = value.trim();
    if (!trimmed || trimmed === this._fileName) return;
    this._fileName = trimmed;
    this.onMutate(this.id);
  }

  get triangleCount(): number {
    return this._triangleCount;
  }

  /**
   * Swap the mesh's geometry. Returns the previous geometry — caller is
   * responsible for either disposing it or holding it for undo. Used by
   * BooleanTool's "Replace A" mode and by PrimitiveSceneObject.regenerate().
   */
  replaceGeometry(
    newGeometry: THREE.BufferGeometry,
    newTriangleCount: number,
  ): THREE.BufferGeometry {
    const old = this.mesh.geometry;
    this.mesh.geometry = newGeometry;
    this._triangleCount = newTriangleCount;
    this.onMutate(this.id);
    return old;
  }

  get stageId(): string {
    return this._stageId;
  }

  get collectionId(): string {
    return this._collectionId;
  }

  setCollection(collectionId: string): void {
    if (collectionId === this._collectionId) return;
    this._collectionId = collectionId;
    this.onMutate(this.id);
  }

  get visible(): boolean {
    return this._visible;
  }

  setVisible(v: boolean): void {
    if (v === this._visible) return;
    this._visible = v;
    this.mesh.visible = v;
    this.onMutate(this.id);
  }

  get opacity(): number {
    return this._opacity;
  }

  setOpacity(value: number): void {
    const v = Math.max(0, Math.min(1, value));
    if (v === this._opacity) return;
    this._opacity = v;
    const mat = this.mesh.material;
    if (v >= 0.999) {
      // Translucent preset wants transparency on regardless — keep depthWrite
      // off in that case to prevent sorting artifacts.
      const isTranslucent = this._preset === 'translucent';
      mat.transparent = isTranslucent;
      mat.opacity = isTranslucent ? 0.55 : 1.0;
      mat.depthWrite = !isTranslucent;
    } else {
      mat.transparent = true;
      mat.opacity = v;
      mat.depthWrite = false;
    }
    mat.needsUpdate = true;
    this.onMutate(this.id);
  }

  get color(): number {
    return this._color;
  }

  setColor(hex: number): void {
    if (hex === this._color) return;
    this._color = hex;
    this.mesh.material.color.setHex(hex);
    this.onMutate(this.id);
  }

  get preset(): MaterialPreset {
    return this._preset;
  }

  setPreset(preset: MaterialPreset): void {
    if (preset === this._preset) return;
    this._preset = preset;
    const spec = MATERIAL_PRESETS[preset];
    applyMaterialPreset(this.mesh.material, preset);
    // Built-in presets (Titanium, PEEK, etc.) stamp their representative color
    // so the user gets a recognizable look without re-tinting separately.
    // Default + Custom keep the current color (`spec.color === null`).
    if (spec.color !== null) {
      this._color = spec.color;
      this.mesh.material.color.setHex(this._color);
    }
    if (preset === 'custom') {
      applyDensity(this.mesh.material, this._density);
    }
    // Re-apply opacity so the preset-specific transparent flag is correct.
    this.setOpacityRaw(this._opacity);
    this.onMutate(this.id);
  }

  get density(): number {
    return this._density;
  }

  /** Only applies if the current preset is 'custom'. */
  setDensity(value: number): void {
    const v = Math.max(0, Math.min(1, value));
    if (v === this._density) return;
    this._density = v;
    if (this._preset === 'custom') {
      applyDensity(this.mesh.material, v);
      this.onMutate(this.id);
    }
  }

  /** Re-apply opacity without firing a duplicate mutation. */
  private setOpacityRaw(v: number): void {
    const mat = this.mesh.material;
    const isTranslucent = this._preset === 'translucent';
    if (v >= 0.999) {
      mat.transparent = isTranslucent;
      mat.opacity = isTranslucent ? 0.55 : 1.0;
      mat.depthWrite = !isTranslucent;
    } else {
      mat.transparent = true;
      mat.opacity = v;
      mat.depthWrite = false;
    }
    mat.needsUpdate = true;
  }

  /** Returns the world-space bounding box of this mesh. */
  getBoundingBox(target = new THREE.Box3()): THREE.Box3 {
    return target.setFromObject(this.mesh, true);
  }

  dispose(disposal: DisposalRegistry): void {
    // Free BVH if present.
    const geom = this.mesh.geometry;
    if (typeof geom.disposeBoundsTree === 'function') {
      try {
        geom.disposeBoundsTree();
      } catch {
        /* noop */
      }
    }
    disposal.disposeObject(this.mesh);
  }
}
