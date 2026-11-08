import * as THREE from 'three';
import type { QualityPreset } from './quality';

/** Creates the WebGL renderer for a quality preset (BUILD_PLAN.md §5.1). */
export function createRenderer(canvas: HTMLCanvasElement, preset: QualityPreset): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: preset.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.pixelRatioCap));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = preset.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Count draw calls across all passes of a frame (shadows, AO, output); the game resets it per frame.
  renderer.info.autoReset = false;
  return renderer;
}
