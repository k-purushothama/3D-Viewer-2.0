import * as THREE from 'three';

type Disposable =
  | THREE.BufferGeometry
  | THREE.Material
  | THREE.Texture
  | THREE.WebGLRenderTarget;

const isMaterial = (m: unknown): m is THREE.Material =>
  !!m && (m as THREE.Material).isMaterial === true;

const isTexture = (t: unknown): t is THREE.Texture =>
  !!t && (t as THREE.Texture).isTexture === true;

const isMesh = (o: THREE.Object3D): o is THREE.Mesh =>
  (o as THREE.Mesh).isMesh === true;

/**
 * Tracks GPU resources so we can deterministically free them.
 * Every BufferGeometry / Material / Texture / RenderTarget allocated by the
 * engine should be passed through track() at creation time.
 */
export class DisposalRegistry {
  private items: Set<Disposable> = new Set();

  track<T extends Disposable>(obj: T): T {
    this.items.add(obj);
    return obj;
  }

  trackMany<T extends Disposable>(objs: T[]): T[] {
    for (const o of objs) this.items.add(o);
    return objs;
  }

  /** Untrack and dispose. */
  private disposeOne(obj: Disposable): void {
    if (!this.items.has(obj)) return;
    this.items.delete(obj);

    if (isMaterial(obj)) {
      // Free any textures assigned to material slots first.
      this.disposeMaterialTextures(obj);
      obj.dispose();
      return;
    }

    if (isTexture(obj)) {
      // DataTexture / VideoTexture may pin large image references.
      const t = obj as THREE.Texture & { image?: unknown };
      if (t.image && (t.image as { close?: () => void }).close) {
        try {
          (t.image as { close: () => void }).close();
        } catch {
          /* noop */
        }
      }
      t.image = null;
      t.dispose();
      return;
    }

    obj.dispose();
  }

  private disposeMaterialTextures(material: THREE.Material): void {
    for (const key of Object.keys(material) as Array<keyof THREE.Material>) {
      const value = (material as unknown as Record<string, unknown>)[
        key as string
      ];
      if (isTexture(value)) {
        this.disposeOne(value);
      }
    }
  }

  /**
   * Recursively disposes geometries, materials and textures attached to obj
   * and all descendants. Removes obj from its parent.
   */
  disposeObject(obj: THREE.Object3D): void {
    // Descendants flagged `skipDispose` (e.g. the shared selection-highlight
    // overlay parented under a selected mesh) must NOT have their geometry /
    // material disposed — those are owned elsewhere and shared. Detach them
    // so they survive the target's deletion.
    const detach: THREE.Object3D[] = [];
    obj.traverse((node) => {
      if (node !== obj && node.userData?.skipDispose) {
        detach.push(node);
        return;
      }
      if (!isMesh(node)) return;
      const mesh = node;
      if (mesh.geometry) this.disposeOne(mesh.geometry);
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        for (const m of mat) this.disposeOne(m);
      } else if (mat) {
        this.disposeOne(mat);
      }
    });
    for (const node of detach) node.removeFromParent();
    obj.removeFromParent();
  }

  disposeAll(): void {
    // Snapshot — disposing materials may chain-dispose textures from the set.
    const snapshot = Array.from(this.items);
    this.items.clear();
    for (const item of snapshot) {
      try {
        if (isMaterial(item)) {
          this.disposeMaterialTextures(item);
          item.dispose();
        } else if (isTexture(item)) {
          item.dispose();
        } else {
          item.dispose();
        }
      } catch (err) {
        console.warn('[DisposalRegistry] dispose threw:', err);
      }
    }
    if (import.meta.env?.DEV && this.items.size > 0) {
      console.warn(
        `[DisposalRegistry] ${this.items.size} entries leaked after disposeAll`,
      );
    }
  }

  size(): number {
    return this.items.size;
  }
}
