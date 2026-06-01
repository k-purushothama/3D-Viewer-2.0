import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { DisposalRegistry } from '../core/DisposalRegistry';
import { ThickLine } from '../annotations/primitives/makeLine2';

const COLOR_FILL = 0x6366f1; // info / indigo
const COLOR_OUTLINE = 0x6366f1;
const ARROW_COLOR = 0xff6633; // accent — pops against the indigo plane fill

const FILL_OPACITY_DEFAULT = 0.18;
const FILL_OPACITY_SELECTED = 0.28;
const OUTLINE_WIDTH_DEFAULT = 1.5;
const OUTLINE_WIDTH_SELECTED = 2.5;

const LABEL_CSS = `
  pointer-events: none;
  user-select: none;
  font-family: var(--font-body, 'Inter', sans-serif);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text, #e7eaf0);
  background: var(--bg-panel, rgba(22, 26, 34, 0.9));
  border: 1px solid var(--border, #232a35);
  padding: 3px 8px;
  border-radius: 6px;
  white-space: nowrap;
  transform: translate(-50%, -50%);
`.replace(/\s+/g, ' ');

/**
 * 3D representation of a Plane: translucent quad + dashed outline + small
 * normal arrow + label. Owned by a Plane instance; lives inside the plane
 * layer's stage Group.
 */
export class PlaneVisual {
  readonly group: THREE.Group;
  private quadMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private outline: ThickLine;
  /** Single arrow pointing in the plane's current normal direction. After
   *  flipNormal() the entire visual group re-orients, so the arrow follows. */
  private arrow: THREE.ArrowHelper;
  private labelObject: CSS2DObject;
  private labelEl: HTMLDivElement;

  constructor(
    disposal: DisposalRegistry,
    resolution: THREE.Vector2,
  ) {
    this.group = new THREE.Group();
    this.group.userData.kind = 'plane';
    this.group.userData.toolRaycast = 'select';

    const fillMat = disposal.track(
      new THREE.MeshBasicMaterial({
        color: COLOR_FILL,
        transparent: true,
        opacity: FILL_OPACITY_DEFAULT,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const fillGeom = disposal.track(new THREE.PlaneGeometry(1, 1));
    this.quadMesh = new THREE.Mesh(fillGeom, fillMat);
    this.quadMesh.userData.kind = 'plane';
    this.quadMesh.userData.toolRaycast = 'select';
    this.quadMesh.renderOrder = 6;
    this.group.add(this.quadMesh);

    this.outline = new ThickLine(
      {
        color: COLOR_OUTLINE,
        linewidth: OUTLINE_WIDTH_DEFAULT,
        dashed: true,
        dashSize: 4,
        gapSize: 4,
        resolution,
        alwaysOnTop: true,
      },
      disposal,
    );
    this.outline.line.userData.kind = 'plane';
    this.outline.line.userData.toolRaycast = 'select';
    this.group.add(this.outline.line);

    this.arrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, 0),
      1, // length set by setSize
      ARROW_COLOR,
      0.2,
      0.12,
    );
    forceAlwaysOnTop(this.arrow);
    this.arrow.userData.toolRaycast = 'skip';
    this.arrow.traverse((o) => {
      o.userData.toolRaycast = 'skip';
    });
    this.group.add(this.arrow);

    this.labelEl = document.createElement('div');
    this.labelEl.style.cssText = LABEL_CSS;
    this.labelEl.textContent = '';
    this.labelObject = new CSS2DObject(this.labelEl);
    this.labelObject.userData.toolRaycast = 'skip';
    this.group.add(this.labelObject);
  }

  /** Position + orient the visual to a plane defined by point/normal/extents. */
  update(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    width: number,
    height: number,
    label: string,
  ): void {
    const halfW = width / 2;
    const halfH = height / 2;
    // Position group at the plane point and orient quad to the normal.
    this.group.position.copy(point);

    // Build a quaternion that rotates +Z to `normal`.
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
    this.group.quaternion.copy(q);

    // Scale the quad: PlaneGeometry was built 1×1, scale to width × height.
    this.quadMesh.scale.set(width, height, 1);

    // Outline is a closed polyline of 5 corners (last == first).
    const c0 = new THREE.Vector3(-halfW, -halfH, 0);
    const c1 = new THREE.Vector3(halfW, -halfH, 0);
    const c2 = new THREE.Vector3(halfW, halfH, 0);
    const c3 = new THREE.Vector3(-halfW, halfH, 0);
    this.outline.setPoints([c0, c1, c2, c3, c0]);

    // Single arrow along the plane's current normal (+Z local). The visual
    // group rotates with the plane, so flipping the normal flips the arrow.
    // depthTest: false (set in forceAlwaysOnTop) keeps it visible from
    // either camera side without needing a back-side duplicate.
    const arrowLen = Math.max(Math.max(width, height) * 0.12, 4);
    this.arrow.setLength(arrowLen, arrowLen * 0.25, arrowLen * 0.15);
    this.arrow.position.set(0, 0, 0);
    this.arrow.setDirection(new THREE.Vector3(0, 0, 1));

    // Label sits at the centroid (origin in local space).
    this.labelObject.position.set(0, 0, 0);
    this.labelEl.textContent = label;
  }

  setSelected(selected: boolean): void {
    this.quadMesh.material.opacity = selected
      ? FILL_OPACITY_SELECTED
      : FILL_OPACITY_DEFAULT;
    this.outline.setLinewidth(
      selected ? OUTLINE_WIDTH_SELECTED : OUTLINE_WIDTH_DEFAULT,
    );
    this.labelEl.style.borderColor = selected
      ? 'var(--accent, #f37021)'
      : 'var(--border, #232a35)';
    this.labelEl.style.color = selected
      ? 'var(--accent, #f37021)'
      : 'var(--text, #e7eaf0)';
  }

  setVisible(v: boolean): void {
    this.group.visible = v;
    // CSS2DRenderer ignores ancestor visibility and resets the label's
    // `display` style every frame from the CSS2DObject's own `.visible`
    // flag. Without flipping that flag too, the plane's quad / outline /
    // arrow hide but the label keeps floating on screen.
    this.labelObject.visible = v;
    this.labelEl.style.display = v ? '' : 'none';
  }

  dispose(): void {
    this.outline.dispose();
    this.labelObject.removeFromParent();
    if (this.labelEl.parentNode) this.labelEl.parentNode.removeChild(this.labelEl);
    this.arrow.dispose();
    this.group.removeFromParent();
  }
}

/** Make an ArrowHelper draw on top of everything so it's not occluded by
 *  the plane quad or other meshes. Without this the back arrow would be
 *  hidden behind the plane fill from the back-facing camera angle. */
function forceAlwaysOnTop(arrow: THREE.ArrowHelper): void {
  arrow.renderOrder = 9;
  arrow.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine) {
      const mat = (o as THREE.Mesh | THREE.Line).material;
      const apply = (m: THREE.Material) => {
        m.depthTest = false;
        m.depthWrite = false;
        m.transparent = true;
        m.needsUpdate = true;
      };
      if (Array.isArray(mat)) mat.forEach(apply);
      else if (mat) apply(mat);
      o.renderOrder = 9;
    }
  });
}
