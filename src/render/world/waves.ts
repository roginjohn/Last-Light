import type * as THREE from 'three';

/** How rough open water is (B33): 1 calm, more in a storm. Every water surface reads it. */
export const waveScale: THREE.IUniform<number> = { value: 1 };

/** Sets the weather's waves (the water feature calls this when the weather changes). */
export function setWaveScale(scale: number): void {
  waveScale.value = scale;
}
