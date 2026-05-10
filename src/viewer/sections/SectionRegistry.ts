import * as THREE from 'three';
import { EventBus } from '../core/EventBus';
import type { SceneManager } from '../core/SceneManager';
import type { PlaneRegistry } from '../geometry/PlaneRegistry';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import { Section } from './Section';
import { SectionCapManager } from './SectionCapManager';

export interface SectionRegistryEvents {
  added: { section: Section };
  removed: { id: string };
  changed: { id: string };
  cleared: void;
  [key: string]: unknown;
}

/**
 * Owns all Sections + maintains the materials' clippingPlanes arrays.
 *
 * Strategy: every time anything changes (a section is added/removed/edited,
 * a plane moves, a SceneObject is added), recompute and re-apply the
 * clippingPlanes set per material. For our object counts this is cheap and
 * avoids subtle staleness bugs.
 */
export class SectionRegistry {
  readonly bus = new EventBus<SectionRegistryEvents>();
  private byId: Map<string, Section> = new Map();
  /** Materials we have written to so we can clear them cleanly when sections drop. */
  private touchedMaterials: Set<THREE.MeshStandardMaterial> = new Set();
  private capManager: SectionCapManager;

  private offPlaneChange: (() => void) | null = null;
  private offPlaneRemoved: (() => void) | null = null;
  private offObjectAdded: (() => void) | null = null;
  private offObjectRemoved: (() => void) | null = null;

  constructor(
    private manager: SceneManager,
    private planes: PlaneRegistry,
    private sceneObjects: SceneObjectRegistry,
  ) {
    this.capManager = new SectionCapManager(manager, planes, sceneObjects);
    // Re-apply when any plane geometry changes (translate, flip, etc.).
    this.offPlaneChange = this.planes.bus.on('changed', () => this.apply());
    // Drop sections whose plane was removed.
    this.offPlaneRemoved = this.planes.bus.on('removed', (e) => {
      const toRemove: string[] = [];
      for (const s of this.byId.values()) {
        if (s.planeId === e.id) toRemove.push(s.id);
      }
      for (const id of toRemove) this.remove(id);
    });
    // Re-apply when objects appear or disappear.
    this.offObjectAdded = this.sceneObjects.bus.on('added', () => this.apply());
    this.offObjectRemoved = this.sceneObjects.bus.on('removed', () =>
      this.apply(),
    );
  }

  add(section: Section): void {
    if (this.byId.has(section.id)) {
      console.warn(`[SectionRegistry] duplicate id ${section.id}`);
      return;
    }
    section.attachChangeHandler(this.onChange);
    this.byId.set(section.id, section);
    this.bus.emit('added', { section });
    this.apply();
  }

  remove(id: string): void {
    const section = this.byId.get(id);
    if (!section) return;
    this.byId.delete(id);
    this.bus.emit('removed', { id });
    this.apply();
  }

  get(id: string): Section | undefined {
    return this.byId.get(id);
  }

  list(): Section[] {
    return Array.from(this.byId.values());
  }

  listByStage(stageId: string): Section[] {
    return this.list().filter((s) => s.stageId === stageId);
  }

  clear(): void {
    for (const id of Array.from(this.byId.keys())) this.remove(id);
    this.bus.emit('cleared', undefined);
  }

  private onChange = (id: string): void => {
    this.bus.emit('changed', { id });
    this.apply();
  };

  /**
   * Recompute every active section's THREE.Plane and assign clippingPlanes
   * arrays per material. Materials with no applicable section get cleared.
   */
  apply(): void {
    // Reset all previously-touched materials.
    for (const mat of this.touchedMaterials) {
      mat.clippingPlanes = null;
      mat.clipIntersection = false;
      mat.clipShadows = false;
      mat.needsUpdate = true;
    }
    this.touchedMaterials.clear();

    // Group enabled sections by scope so each material gets the right planes.
    const enabled = this.list().filter((s) => s.enabled);

    // Update each section's THREE.Plane from the underlying Plane + offset.
    for (const section of enabled) {
      const plane = this.planes.get(section.planeId);
      if (!plane) continue;
      section.recompute(plane);
    }

    // Always refresh caps — when the list is empty we still need to dispose
    // any previously-built cap meshes. Early-returning before this call left
    // stale stencil ghosts in the scene.
    this.capManager.update(enabled);

    if (enabled.length === 0) {
      this.manager.requestRender();
      return;
    }

    // Iterate every loaded SceneObject — apply the union of in-scope sections.
    for (const obj of this.sceneObjects.list()) {
      const objStageSections = enabled.filter(
        (s) => s.stageId === obj.stageId,
      );
      const applicable: THREE.Plane[] = [];
      for (const section of objStageSections) {
        if (section.scope === 'stage') {
          applicable.push(section.threePlane);
        } else if (section.scope.objectIds.includes(obj.id)) {
          applicable.push(section.threePlane);
        }
      }
      const mat = obj.mesh.material as THREE.MeshStandardMaterial;
      if (applicable.length > 0) {
        mat.clippingPlanes = applicable;
        mat.clipIntersection = false;
        mat.needsUpdate = true;
        this.touchedMaterials.add(mat);
      }
    }

    this.manager.requestRender();
  }

  dispose(): void {
    this.offPlaneChange?.();
    this.offPlaneRemoved?.();
    this.offObjectAdded?.();
    this.offObjectRemoved?.();
    this.capManager.dispose();
    this.clear();
    this.bus.clear();
  }
}
