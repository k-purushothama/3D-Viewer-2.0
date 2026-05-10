import * as THREE from 'three';
import type { SceneManager } from '../core/SceneManager';
import type { Section } from './Section';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import type { PlaneRegistry } from '../geometry/PlaneRegistry';

/**
 * Stencil-based cross-section cap rendering.
 *
 * For every active Section we add three things to the scene:
 *
 *   1. Per-affected-mesh "back-face stencil ghost"  → increments the stencil
 *      buffer wherever a back-facing fragment passes (with the section's
 *      clipping plane active, so only the kept side contributes).
 *   2. Per-affected-mesh "front-face stencil ghost" → decrements the stencil
 *      buffer for front-facing fragments on the same kept side.
 *   3. A single cap quad on the cut plane that draws colour where
 *      stencil != 0 — i.e. where the cut plane intersects the mesh interior.
 *
 * Net effect: cross-sections are filled with a flat colour, giving the
 * impression of a solid cut through the anatomy instead of a hollow opening.
 *
 * Tear down + rebuild on every change. Cheap for our object counts.
 */

const CAP_COLOR_DEFAULT = 0xeae0c8; // bone-cream — visible against dark scene

interface SectionCaps {
  /** All ghost + cap meshes for this section, parented to a single group. */
  group: THREE.Group;
  ghostMaterials: THREE.Material[];
  capMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  capMaterial: THREE.MeshBasicMaterial;
  capGeometry: THREE.PlaneGeometry;
  /** Identity of the structural state — only rebuild when this changes. */
  signature: string;
}

export class SectionCapManager {
  private state = new Map<string, SectionCaps>();

  constructor(
    private manager: SceneManager,
    private planes: PlaneRegistry,
    private sceneObjects: SceneObjectRegistry,
  ) {}

  /**
   * Sync caps with the given list of enabled sections. Fast path: if a
   * section's structural state (scope + plane id + in-scope objects) hasn't
   * changed, only update the cap quad's transform — important so dragging
   * the offset slider doesn't allocate new materials every frame. Slow path
   * (rebuild) only fires when something structural changes.
   */
  update(sections: Section[]): void {
    const seen = new Set<string>();
    for (const section of sections) {
      if (!section.enabled) continue;
      seen.add(section.id);
      const sig = this.computeSignature(section);
      const existing = this.state.get(section.id);
      if (existing && existing.signature === sig) {
        this.repositionCap(existing, section);
      } else {
        if (existing) this.disposeSection(section.id);
        this.buildForSection(section, sig);
      }
    }
    for (const id of Array.from(this.state.keys())) {
      if (!seen.has(id)) this.disposeSection(id);
    }
    this.manager.requestRender();
  }

  private computeSignature(section: Section): string {
    const scope =
      section.scope === 'stage'
        ? 'stage'
        : `obj:${section.scope.objectIds.slice().sort().join(',')}`;
    const inScopeIds = this.sceneObjects
      .list()
      .filter((o) => o.mesh.visible && o.stageId === section.stageId)
      .filter((o) =>
        section.scope === 'stage'
          ? true
          : section.scope.objectIds.includes(o.id),
      )
      .map((o) => o.id)
      .sort()
      .join(',');
    return `${section.planeId}|${section.side}|${scope}|${inScopeIds}`;
  }

  private repositionCap(caps: SectionCaps, section: Section): void {
    // The SectionTool's live preview removes + re-adds the preview section on
    // every offset tick, which produces a NEW Section instance with its own
    // threePlane. Our ghost materials cached `clippingPlanes = [oldPlane]`,
    // so the stencil pattern stayed at the old plane position even though
    // the cap quad moved. Re-bind the ghost materials' clipping-plane
    // references to the section's CURRENT threePlane each tick.
    for (const mat of caps.ghostMaterials) {
      const m = mat as THREE.MeshBasicMaterial;
      if (m.clippingPlanes && m.clippingPlanes.length > 0) {
        m.clippingPlanes[0] = section.threePlane;
      }
    }

    const capCenter = section.threePlane.normal
      .clone()
      .multiplyScalar(-section.threePlane.constant);
    caps.capMesh.position.copy(capCenter);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      section.threePlane.normal,
    );
    caps.capMesh.quaternion.copy(q);
    caps.capMesh.updateMatrix();
    caps.capMesh.updateMatrixWorld(true);
  }

  private buildForSection(section: Section, signature: string): void {
    const plane = this.planes.get(section.planeId);
    if (!plane) return;

    const inScopeObjects = this.sceneObjects.list().filter((obj) => {
      if (!obj.mesh.visible) return false;
      if (obj.stageId !== section.stageId) return false;
      if (section.scope === 'stage') return true;
      return section.scope.objectIds.includes(obj.id);
    });
    if (inScopeObjects.length === 0) return;

    const group = new THREE.Group();
    group.name = `SectionCap:${section.id}`;
    group.userData.toolRaycast = 'skip';
    group.userData.kind = 'sectionCap';

    const ghostMaterials: THREE.Material[] = [];

    // The clipping plane already lives on `section.threePlane`; we share it
    // with the ghost materials so flips, offsets and side toggles update
    // automatically without us having to rebuild on every offset tick.
    for (const obj of inScopeObjects) {
      const back = makeStencilMaterial(
        THREE.BackSide,
        THREE.IncrementWrapStencilOp,
        section.threePlane,
      );
      const front = makeStencilMaterial(
        THREE.FrontSide,
        THREE.DecrementWrapStencilOp,
        section.threePlane,
      );
      ghostMaterials.push(back, front);

      const backMesh = new THREE.Mesh(obj.mesh.geometry, back);
      copyTransform(backMesh, obj.mesh);
      backMesh.renderOrder = 1;
      backMesh.userData.toolRaycast = 'skip';
      group.add(backMesh);

      const frontMesh = new THREE.Mesh(obj.mesh.geometry, front);
      copyTransform(frontMesh, obj.mesh);
      frontMesh.renderOrder = 1;
      frontMesh.userData.toolRaycast = 'skip';
      group.add(frontMesh);
    }

    // Cap quad sized to comfortably cover the active stage's bounding sphere.
    // Larger than necessary is fine — fragments outside the mesh fail the
    // stencil test and get discarded.
    const stageBox = this.manager.stages.getActiveBoundingBox();
    const sphere = new THREE.Sphere();
    if (!stageBox.isEmpty()) stageBox.getBoundingSphere(sphere);
    const capSize = Math.max(sphere.radius * 4, plane.size * 2, 200);

    const capGeometry = new THREE.PlaneGeometry(capSize, capSize);
    const capMaterial = new THREE.MeshBasicMaterial({
      color: CAP_COLOR_DEFAULT,
      side: THREE.DoubleSide,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ReplaceStencilOp,
      stencilZFail: THREE.ReplaceStencilOp,
      stencilZPass: THREE.ReplaceStencilOp,
      polygonOffset: true,
      // Push the cap *toward* the kept side a touch so it doesn't z-fight
      // with the mesh's clipped boundary edge.
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const capMesh = new THREE.Mesh(capGeometry, capMaterial);
    capMesh.name = `SectionCapQuad:${section.id}`;
    capMesh.userData.toolRaycast = 'skip';
    // Render after the stencil ghosts, before the main scene's regular meshes.
    capMesh.renderOrder = 2;

    // section.threePlane: n·x + constant = 0  → coplanar point = -n * constant
    const capCenter = section.threePlane.normal
      .clone()
      .multiplyScalar(-section.threePlane.constant);
    capMesh.position.copy(capCenter);
    // Orient the quad so its local +Z aligns with the plane normal.
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      section.threePlane.normal,
    );
    capMesh.quaternion.copy(q);
    capMesh.updateMatrix();

    group.add(capMesh);

    this.manager.scene.add(group);
    this.state.set(section.id, {
      group,
      ghostMaterials,
      capMesh,
      capMaterial,
      capGeometry,
      signature,
    });
  }

  private disposeSection(sectionId: string): void {
    const cap = this.state.get(sectionId);
    if (!cap) return;
    this.manager.scene.remove(cap.group);
    for (const m of cap.ghostMaterials) m.dispose();
    cap.capMaterial.dispose();
    cap.capGeometry.dispose();
    this.state.delete(sectionId);
  }

  dispose(): void {
    for (const id of Array.from(this.state.keys())) this.disposeSection(id);
  }
}

/**
 * Build a stencil-write-only material that operates on one face side
 * (front or back) and increments / decrements the stencil buffer wherever
 * a fragment passes. Both sides share the section's clipping plane so that
 * only the kept side participates in the stencil count.
 */
function makeStencilMaterial(
  side: THREE.Side,
  op: THREE.StencilOp,
  clippingPlane: THREE.Plane,
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial();
  mat.depthWrite = false;
  mat.depthTest = false;
  mat.colorWrite = false;
  mat.side = side;
  mat.clippingPlanes = [clippingPlane];
  mat.stencilWrite = true;
  mat.stencilFunc = THREE.AlwaysStencilFunc;
  mat.stencilFail = op;
  mat.stencilZFail = op;
  mat.stencilZPass = op;
  return mat;
}

function copyTransform(target: THREE.Object3D, source: THREE.Object3D): void {
  target.position.copy(source.position);
  target.quaternion.copy(source.quaternion);
  target.scale.copy(source.scale);
  target.matrixAutoUpdate = source.matrixAutoUpdate;
  target.updateMatrix();
  target.updateMatrixWorld(true);
}
