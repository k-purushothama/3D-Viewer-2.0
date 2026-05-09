import * as THREE from 'three';

export type MaterialPreset =
  | 'default'
  | 'metal'
  | 'plastic'
  | 'matte'
  | 'glossy'
  | 'translucent';

export interface MaterialPresetSpec {
  id: MaterialPreset;
  label: string;
  /** Free-text description for tooltip / UI. */
  description: string;
  apply: (material: THREE.MeshStandardMaterial) => void;
}

/**
 * Curated set of presets covering the surgical workflow:
 *   - default  bone-like (most STL anatomy)
 *   - metal    implants / plates / screws
 *   - plastic  surgical guides
 *   - matte    soft tissue
 *   - glossy   wet-tissue / scan
 *   - translucent  reference overlays
 */
export const MATERIAL_PRESETS: Record<MaterialPreset, MaterialPresetSpec> = {
  default: {
    id: 'default',
    label: 'Default',
    description: 'Balanced PBR — works for bone and most anatomy.',
    apply: (m) => {
      m.roughness = 0.55;
      m.metalness = 0.05;
      m.flatShading = false;
      m.envMapIntensity = 1.0;
      m.needsUpdate = true;
    },
  },
  metal: {
    id: 'metal',
    label: 'Metal',
    description: 'High metalness, low roughness — implants, plates, screws.',
    apply: (m) => {
      m.roughness = 0.25;
      m.metalness = 1.0;
      m.flatShading = false;
      m.envMapIntensity = 1.4;
      m.needsUpdate = true;
    },
  },
  plastic: {
    id: 'plastic',
    label: 'Plastic',
    description: 'Surgical guides, splints, printed parts.',
    apply: (m) => {
      m.roughness = 0.4;
      m.metalness = 0.0;
      m.flatShading = false;
      m.envMapIntensity = 1.0;
      m.needsUpdate = true;
    },
  },
  matte: {
    id: 'matte',
    label: 'Matte',
    description: 'Soft, diffuse — ideal for soft tissue.',
    apply: (m) => {
      m.roughness = 0.95;
      m.metalness = 0.0;
      m.flatShading = false;
      m.envMapIntensity = 0.8;
      m.needsUpdate = true;
    },
  },
  glossy: {
    id: 'glossy',
    label: 'Glossy',
    description: 'Reflective — wet tissue or scan surfaces.',
    apply: (m) => {
      m.roughness = 0.12;
      m.metalness = 0.0;
      m.flatShading = false;
      m.envMapIntensity = 1.2;
      m.needsUpdate = true;
    },
  },
  translucent: {
    id: 'translucent',
    label: 'Translucent',
    description: 'Reference overlay — see-through finish.',
    apply: (m) => {
      m.roughness = 0.4;
      m.metalness = 0.0;
      m.flatShading = false;
      m.envMapIntensity = 1.0;
      m.transparent = true;
      m.opacity = Math.min(m.opacity, 0.55);
      m.depthWrite = false;
      m.needsUpdate = true;
    },
  },
};

export function applyMaterialPreset(
  material: THREE.MeshStandardMaterial,
  preset: MaterialPreset,
): void {
  const spec = MATERIAL_PRESETS[preset];
  spec.apply(material);
}

export const MATERIAL_PRESET_LIST: MaterialPresetSpec[] = Object.values(
  MATERIAL_PRESETS,
);
