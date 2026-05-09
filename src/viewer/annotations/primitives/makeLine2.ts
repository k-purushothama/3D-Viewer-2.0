import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { DisposalRegistry } from '../../core/DisposalRegistry';

export interface Line2Options {
  color: number;
  /** Pixel-space line width when worldUnits is false. */
  linewidth: number;
  dashed?: boolean;
  dashSize?: number;
  gapSize?: number;
  /** Pixel-space resolution (renderer size). Required for proper widths. */
  resolution: THREE.Vector2;
  transparent?: boolean;
  opacity?: number;
  /** When true, line draws on top of geometry. */
  alwaysOnTop?: boolean;
}

/**
 * Factory for thick screen-space lines (Line2). Returns an object that bundles
 * the Line2 instance with its mutable LineMaterial — keeps callers from
 * digging through .material on every update.
 */
export class ThickLine {
  readonly line: Line2;
  readonly material: LineMaterial;
  readonly geometry: LineGeometry;

  constructor(options: Line2Options, disposal: DisposalRegistry) {
    this.geometry = disposal.track(
      new LineGeometry(),
    ) as unknown as LineGeometry;
    // LineGeometry isn't a BufferGeometry instance the registry recognizes; it
    // *extends* one so disposal works. The cast above is just to satisfy the
    // generic — registry.track returns the same instance.

    this.material = new LineMaterial({
      color: options.color,
      linewidth: options.linewidth,
      worldUnits: false,
      dashed: !!options.dashed,
      dashSize: options.dashSize ?? 4,
      gapSize: options.gapSize ?? 4,
      transparent: options.transparent ?? false,
      opacity: options.opacity ?? 1,
      alphaToCoverage: true,
    });
    this.material.resolution.copy(options.resolution);
    if (options.alwaysOnTop) {
      this.material.depthTest = false;
      this.material.depthWrite = false;
    }
    disposal.track(this.material);
    registerLineMaterial(this.material);

    this.line = new Line2(this.geometry, this.material);
    // Don't call computeLineDistances yet — geometry has no positions and
    // Line2 would dereference an undefined instanceStart attribute.
    if (options.alwaysOnTop) this.line.renderOrder = 999;
  }

  /** Replace the polyline with a new sequence of points. */
  setPoints(points: THREE.Vector3[]): void {
    if (points.length < 2) {
      // LineGeometry.setPositions() with fewer than 2 points produces a
      // negative-length Float32Array. Hide the line instead.
      this.line.visible = false;
      return;
    }
    const flat = new Float32Array(points.length * 3);
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      flat[i * 3] = p.x;
      flat[i * 3 + 1] = p.y;
      flat[i * 3 + 2] = p.z;
    }
    this.geometry.setPositions(flat);
    this.line.computeLineDistances();
    this.line.visible = true;
  }

  setColor(color: number): void {
    this.material.color.setHex(color);
  }

  setLinewidth(linewidth: number): void {
    this.material.linewidth = linewidth;
  }

  setDashed(dashed: boolean): void {
    this.material.dashed = dashed;
    this.material.needsUpdate = true;
  }

  /** Called on viewer resize so screen-space widths stay consistent. */
  setResolution(width: number, height: number): void {
    this.material.resolution.set(width, height);
  }

  /** Free GPU resources. Disposal is also handled via DisposalRegistry, but
   *  this ensures the material is unregistered from the global resize set. */
  dispose(): void {
    unregisterLineMaterial(this.material);
  }
}

/**
 * Mutable handle to all LineMaterials in the scene — SceneManager calls
 * `applyResolution(w, h)` on resize so every Line2 stays correctly scaled.
 */
const _allLineMaterials: Set<LineMaterial> = new Set();

export function registerLineMaterial(m: LineMaterial): void {
  _allLineMaterials.add(m);
}

export function unregisterLineMaterial(m: LineMaterial): void {
  _allLineMaterials.delete(m);
}

export function applyResolutionToAll(width: number, height: number): void {
  for (const m of _allLineMaterials) {
    m.resolution.set(width, height);
  }
}
