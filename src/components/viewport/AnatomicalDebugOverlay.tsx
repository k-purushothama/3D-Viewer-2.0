import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Bug, X } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import styles from './AnatomicalDebugOverlay.module.css';

/**
 * Wireframe bounding box around all visible meshes plus six anatomical
 * direction labels at each face center (Anterior / Posterior / Superior /
 * Inferior / Left / Right). Helps the user verify that the anatomical view
 * picker maps correctly onto the model's actual orientation.
 *
 * Mounted as a small toggle button at the top of the bottom-right corner;
 * clicking it injects a wireframe Box3Helper + CSS2D labels into the scene.
 * The mapping below assumes a typical CT-derived STL with patient-superior
 * along world +Z. If your model uses a different convention, the labels
 * will reveal the mismatch.
 */
// Face labels reflect the orientation of the user's STL: patient superior
// along world +Z, anterior along world -Y, patient-left along world +X.
const FACE_LABELS: Array<{ axis: 'x' | 'y' | 'z'; sign: 1 | -1; text: string }> = [
  { axis: 'z', sign: 1, text: 'Superior' },
  { axis: 'z', sign: -1, text: 'Inferior' },
  { axis: 'y', sign: -1, text: 'Anterior' },
  { axis: 'y', sign: 1, text: 'Posterior' },
  { axis: 'x', sign: 1, text: 'Left (patient)' },
  { axis: 'x', sign: -1, text: 'Right (patient)' },
];

const LABEL_CSS = `
  pointer-events: none;
  user-select: none;
  font-family: var(--font-heading, 'Mulish', sans-serif);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #fff;
  background: rgba(243, 112, 33, 0.85);
  padding: 3px 8px;
  border-radius: 4px;
  white-space: nowrap;
  transform: translate(-50%, -50%);
  border: 1px solid rgba(255, 255, 255, 0.25);
`.replace(/\s+/g, ' ');

export function AnatomicalDebugOverlay() {
  const { manager } = useViewer();
  const [enabled, setEnabled] = useState(false);
  const groupRef = useRef<THREE.Group | null>(null);
  const labelsRef = useRef<HTMLDivElement[]>([]);

  useEffect(() => {
    if (!manager) return;
    if (!enabled) {
      // Tear down any prior overlay.
      if (groupRef.current) {
        manager.scene.remove(groupRef.current);
        groupRef.current = null;
      }
      for (const el of labelsRef.current) el.remove();
      labelsRef.current = [];
      manager.requestRender();
      return;
    }

    const group = new THREE.Group();
    group.name = 'AnatomicalDebugOverlay';
    group.userData.toolRaycast = 'skip';
    groupRef.current = group;
    manager.scene.add(group);

    const rebuild = () => {
      // Clear previous contents.
      while (group.children.length > 0) {
        const child = group.children[0]!;
        group.remove(child);
        if ('geometry' in child) {
          const g = (child as THREE.LineSegments).geometry;
          if (g) g.dispose();
        }
        if ('material' in child) {
          const m = (child as THREE.LineSegments).material;
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else if (m) (m as THREE.Material).dispose();
        }
      }
      for (const el of labelsRef.current) el.remove();
      labelsRef.current = [];

      const box = new THREE.Box3();
      const tmp = new THREE.Box3();
      let any = false;
      for (const obj of manager.sceneObjects.list()) {
        if (!obj.mesh.visible) continue;
        tmp.setFromObject(obj.mesh, true);
        if (tmp.isEmpty()) continue;
        if (any) box.union(tmp);
        else {
          box.copy(tmp);
          any = true;
        }
      }
      if (!any || box.isEmpty()) {
        manager.requestRender();
        return;
      }

      // Wireframe Box3Helper, accent color, depth-tested off so it's always
      // visible.
      const helper = new THREE.Box3Helper(box, new THREE.Color(0xff6633));
      const lineMat = (helper.material as THREE.LineBasicMaterial);
      lineMat.depthTest = false;
      lineMat.depthWrite = false;
      lineMat.transparent = true;
      helper.renderOrder = 9;
      helper.userData.toolRaycast = 'skip';
      group.add(helper);

      const center = new THREE.Vector3();
      box.getCenter(center);
      const size = new THREE.Vector3();
      box.getSize(size);

      for (const face of FACE_LABELS) {
        const el = document.createElement('div');
        el.style.cssText = LABEL_CSS;
        el.textContent = face.text;
        const obj = new CSS2DObject(el);
        const pos = center.clone();
        const half = size[face.axis] / 2;
        if (face.axis === 'x') pos.x += face.sign * half;
        else if (face.axis === 'y') pos.y += face.sign * half;
        else pos.z += face.sign * half;
        obj.position.copy(pos);
        obj.userData.toolRaycast = 'skip';
        group.add(obj);
        labelsRef.current.push(el);
      }
      manager.requestRender();
    };

    rebuild();
    const offs = [
      manager.sceneObjects.bus.on('added', rebuild),
      manager.sceneObjects.bus.on('removed', rebuild),
      manager.sceneObjects.bus.on('changed', rebuild),
      manager.sceneObjects.bus.on('cleared', rebuild),
      manager.bus.on('stageChange', rebuild),
      manager.bus.on('stageMembersChanged', rebuild),
    ];

    return () => {
      offs.forEach((off) => off());
      if (groupRef.current) {
        manager.scene.remove(groupRef.current);
        groupRef.current = null;
      }
      for (const el of labelsRef.current) el.remove();
      labelsRef.current = [];
      manager.requestRender();
    };
  }, [manager, enabled]);

  return (
    <button
      type="button"
      className={styles.toggle}
      data-enabled={enabled || undefined}
      onClick={() => setEnabled((v) => !v)}
      title={
        enabled
          ? 'Hide anatomical orientation guide'
          : 'Show anatomical orientation guide'
      }
      aria-label="Toggle anatomical orientation guide"
      aria-pressed={enabled}
    >
      {enabled ? <X size={13} strokeWidth={2.5} /> : <Bug size={13} strokeWidth={2} />}
    </button>
  );
}
