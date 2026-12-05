/**
 * Photo mode's looks (B54, mockup 21): a colour grade applied after the colour output, so what the
 * panel shows is what the PNG holds. Data only; `passes.ts` turns a look into shader uniforms.
 */
export const LOOKS = ['none', 'film', 'mono', 'warm', 'cold', 'night'] as const;
export type Look = (typeof LOOKS)[number];

export interface Grade {
  /** Multiplies the colour (white balance). */
  tint: readonly [number, number, number];
  /** 0 = grey, 1 = as rendered. */
  saturation: number;
  /** Around mid-grey; 1 = as rendered. */
  contrast: number;
  /** Raises the blacks (a faded print). */
  lift: number;
  /** How much the corners darken. */
  vignette: number;
  /** Grain strength (static: the shot is still). */
  grain: number;
  /** Night vision: brightness through a green phosphor, with scan lines. */
  nightVision: boolean;
}

export const GRADES: Readonly<Record<Look, Grade>> = {
  none: { tint: [1, 1, 1], saturation: 1, contrast: 1, lift: 0, vignette: 0, grain: 0, nightVision: false },
  film: { tint: [1.04, 1, 0.93], saturation: 0.86, contrast: 1.1, lift: 0.05, vignette: 0.32, grain: 0.06, nightVision: false },
  mono: { tint: [1, 1, 1], saturation: 0, contrast: 1.2, lift: 0.02, vignette: 0.38, grain: 0.05, nightVision: false },
  warm: { tint: [1.1, 1.01, 0.86], saturation: 1.08, contrast: 1.04, lift: 0.02, vignette: 0.18, grain: 0, nightVision: false },
  cold: { tint: [0.88, 0.98, 1.12], saturation: 0.85, contrast: 1.06, lift: 0.03, vignette: 0.2, grain: 0, nightVision: false },
  night: { tint: [1, 1, 1], saturation: 0, contrast: 1.1, lift: 0, vignette: 0.75, grain: 0.14, nightVision: true },
};

export const isLook = (v: string): v is Look => (LOOKS as readonly string[]).includes(v);
