/**
 * Auto-color rotation. Picked to be visually distinct on the dark viewport
 * while staying within the warm/cool spread shown in the brief.
 */
export const PALETTE: number[] = [
  0xb59b8a, // tan
  0xe26d8a, // pink
  0xa097e5, // lavender
  0xc7b59a, // bone
  0x85af9a, // sage
  0x8b82e5, // iris
  0xe09a72, // peach
  0x9aabbf, // steel
  0xd9b98c, // wheat
  0x9c77e2, // purple
];

export function nextColor(usedCount: number): number {
  return PALETTE[usedCount % PALETTE.length]!;
}

/** Hex string '#rrggbb' for UI components. */
export function hexString(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

export function parseHexString(input: string): number | null {
  const clean = input.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return parseInt(clean, 16);
}
