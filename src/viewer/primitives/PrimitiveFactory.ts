import * as THREE from 'three';
import { nanoid } from 'nanoid';
import type { SceneManager } from '../core/SceneManager';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import {
  PRIMITIVE_DEFAULTS,
  PRIMITIVE_LABELS,
  type PrimitiveKind,
  type PrimitiveParams,
} from './PrimitiveKind';
import { buildPrimitiveGeometry, triangleCountFor } from './PrimitiveDefs';
import { PrimitiveSceneObject } from './PrimitiveSceneObject';
import { nextColor } from '../loaders/colorPalette';

interface CreateOptions {
  stageId: string;
  collectionId: string;
  /** Kind of primitive to spawn. */
  kind: PrimitiveKind;
  /** Override parameters; defaults applied for unspecified fields. */
  params?: Partial<PrimitiveParams>;
  /** World position. Defaults to active stage centroid or origin. */
  position?: THREE.Vector3;
  /** Display label. Defaults to "Sphere 1" / "Box 1" with auto-incrementing index. */
  name?: string;
  /** Color. Defaults to next palette entry. */
  color?: number;
}

/**
 * Builds a PrimitiveSceneObject from a kind + parametric overrides and adds
 * it to the registry.
 */
export class PrimitiveFactory {
  private nameCounters: Map<string, number> = new Map();
  private colorCounter = 0;

  constructor(
    private manager: SceneManager,
    private sceneObjects: SceneObjectRegistry,
  ) {}

  create(options: CreateOptions): PrimitiveSceneObject {
    const defaults = PRIMITIVE_DEFAULTS[options.kind];
    const params = { ...defaults, ...options.params } as PrimitiveParams;

    const geometry = this.manager.registry.track(buildPrimitiveGeometry(params));
    if (typeof geometry.computeBoundsTree === 'function') {
      try {
        geometry.computeBoundsTree();
      } catch {
        /* noop */
      }
    }

    const color = options.color ?? nextColor(this.colorCounter++);
    const material = this.manager.registry.track(
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.55,
        metalness: 0.05,
        flatShading: false,
        side: THREE.DoubleSide,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
      }),
    );

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    mesh.matrixAutoUpdate = false;
    if (options.position) mesh.position.copy(options.position);
    else mesh.position.copy(this.defaultSpawnPosition(options.stageId));
    mesh.updateMatrix();

    const name = options.name ?? this.nextName(options.kind, options.stageId);

    const obj = new PrimitiveSceneObject({
      id: nanoid(10),
      fileName: name,
      mesh,
      stageId: options.stageId,
      collectionId: options.collectionId,
      triangleCount: triangleCountFor(geometry),
      initialColor: color,
      onMutate: this.sceneObjects.onObjectMutate,
      params,
      disposal: this.manager.registry,
    });
    this.sceneObjects.add(obj);
    return obj;
  }

  private defaultSpawnPosition(stageId: string): THREE.Vector3 {
    const stage = this.manager.stages.getStage(stageId);
    if (!stage) return new THREE.Vector3();
    const box = stage.getBoundingBox();
    if (box.isEmpty()) return new THREE.Vector3();
    const c = new THREE.Vector3();
    box.getCenter(c);
    return c;
  }

  private nextName(kind: PrimitiveKind, stageId: string): string {
    const key = `${stageId}:${kind}`;
    const next = (this.nameCounters.get(key) ?? 0) + 1;
    this.nameCounters.set(key, next);
    return `${PRIMITIVE_LABELS[kind]} ${next}`;
  }
}
