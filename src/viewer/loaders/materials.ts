import * as THREE from 'three';

export type MaterialPreset =
  | 'default'
  | 'titanium'
  | 'stainlessSteel'
  | 'cobaltChrome'
  | 'peek'
  | 'translucent'
  | 'custom';

export interface MaterialPresetSpec {
  id: MaterialPreset;
  label: string;
  /** Free-text description for tooltip / UI. */
  description: string;
  /** Representative color the preset stamps onto the mesh. `null` means
   *  "preserve the user's existing color" — used by 'default' and 'custom'. */
  color: number | null;
  apply: (material: THREE.MeshStandardMaterial) => void;
}

/**
 * Materials curated for orthognathic surgical planning.
 *
 * Built-in presets (Titanium, Stainless Steel, Cobalt Chrome, PEEK) stamp
 * BOTH a representative color AND PBR settings — so picking "Titanium"
 * gives you a recognizable titanium look without re-tinting through the
 * color swatch. The 'default' and 'custom' presets preserve whatever color
 * the user already chose; 'custom' additionally exposes a density slider.
 */
export const MATERIAL_PRESETS: Record<MaterialPreset, MaterialPresetSpec> = {
  default: {
    id: 'default',
    label: 'Default',
    description: 'Balanced PBR — works for bone and most anatomy.',
    color: null,
    apply: (m) => {
      m.roughness = 0.55;
      m.metalness = 0.05;
      m.flatShading = false;
      m.envMapIntensity = 1.0;
      m.needsUpdate = true;
    },
  },
  titanium: {
    id: 'titanium',
    label: 'Titanium',
    description: 'Mid-grey metallic — implants, plates.',
    color: 0xb5b9bf,
    apply: (m) => {
      m.roughness = 0.32;
      m.metalness = 0.85;
      m.flatShading = false;
      m.envMapIntensity = 1.4;
      m.needsUpdate = true;
    },
  },
  stainlessSteel: {
    id: 'stainlessSteel',
    label: 'Stainless steel',
    description: 'Highly polished bright steel.',
    color: 0xc6cbd2,
    apply: (m) => {
      m.roughness = 0.18;
      m.metalness = 0.95;
      m.flatShading = false;
      m.envMapIntensity = 1.5;
      m.needsUpdate = true;
    },
  },
  cobaltChrome: {
    id: 'cobaltChrome',
    label: 'Cobalt chrome',
    description: 'Dark dense alloy — orthopedic prosthetics.',
    color: 0x9aa3af,
    apply: (m) => {
      m.roughness = 0.22;
      m.metalness = 1.0;
      m.flatShading = false;
      m.envMapIntensity = 1.5;
      m.needsUpdate = true;
    },
  },
  peek: {
    id: 'peek',
    label: 'PEEK',
    description: 'Engineering polymer — tan, semi-glossy.',
    color: 0xd4c69b,
    apply: (m) => {
      m.roughness = 0.42;
      m.metalness = 0.0;
      m.flatShading = false;
      m.envMapIntensity = 1.0;
      m.needsUpdate = true;
    },
  },
  translucent: {
    id: 'translucent',
    label: 'Translucent',
    description: 'Reference overlay — see-through finish.',
    color: 0xa3b1c2,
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
  custom: {
    id: 'custom',
    label: 'Custom',
    description: 'Keeps your color; tune density to taste.',
    color: null,
    apply: (m) => {
      // Defaults; the live density slider further adjusts roughness so the
      // visual feedback matches the chosen "density" value.
      m.roughness = 0.55;
      m.metalness = 0.05;
      m.flatShading = false;
      m.envMapIntensity = 1.0;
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

/**
 * Apply a "density" value (0..1) to the material — higher density = smoother,
 * slightly more reflective surface. Used by the 'custom' preset's slider so
 * the visual finish responds to the user's input.
 */
export function applyDensity(
  material: THREE.MeshStandardMaterial,
  density: number,
): void {
  const d = Math.max(0, Math.min(1, density));
  // Map: 0 → fully matte (rough), 1 → polished. Metalness scales gently.
  material.roughness = 0.95 - d * 0.85;
  material.metalness = d * 0.4;
  material.envMapIntensity = 0.8 + d * 0.6;
  material.needsUpdate = true;
}

export const MATERIAL_PRESET_LIST: MaterialPresetSpec[] = Object.values(
  MATERIAL_PRESETS,
);
