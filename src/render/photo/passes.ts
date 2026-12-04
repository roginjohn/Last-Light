import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { Grade } from './looks';

/** A pass's uniform by name (they're all declared below). */
function uni(pass: ShaderPass, name: string): THREE.IUniform {
  const u = pass.uniforms[name];
  if (!u) throw new Error(`photo pass has no uniform ${name}`);
  return u;
}

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * Depth of field as a tilt-shift (B54): sharp in a band across the subject's height on screen,
 * blurring above and below it. Seen from above, distance runs up the screen, so the band reads as
 * focus; it needs no depth buffer, so the crowds' own skinning shaders stay right. One axis per pass.
 */
export function tiltShiftPass(axis: 'x' | 'y'): ShaderPass {
  const pass = new ShaderPass({
    name: `TiltShift${axis.toUpperCase()}`,
    uniforms: {
      tDiffuse: { value: null },
      step: { value: new THREE.Vector2() },
      amount: { value: 0 },
      focus: { value: 0.5 },
      band: { value: 0.08 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform vec2 step; uniform float amount, focus, band; varying vec2 vUv;
      void main() {
        float r = amount * smoothstep(band, band + 0.35, abs(vUv.y - focus));
        vec2 o = step * r * 0.8;
        vec4 c = texture2D(tDiffuse, vUv) * 0.2042;
        c += (texture2D(tDiffuse, vUv + o) + texture2D(tDiffuse, vUv - o)) * 0.1802;
        c += (texture2D(tDiffuse, vUv + 2.0 * o) + texture2D(tDiffuse, vUv - 2.0 * o)) * 0.1238;
        c += (texture2D(tDiffuse, vUv + 3.0 * o) + texture2D(tDiffuse, vUv - 3.0 * o)) * 0.0663;
        c += (texture2D(tDiffuse, vUv + 4.0 * o) + texture2D(tDiffuse, vUv - 4.0 * o)) * 0.0276;
        gl_FragColor = c;
      }`,
  });
  return pass;
}

/** Sets a tilt-shift pass for a buffer `w`×`h` px: `amount` 0..1, `focus` the sharp band's height (0 = bottom). */
export function setTiltShift(pass: ShaderPass, axis: 'x' | 'y', w: number, h: number, amount: number, focus: number): void {
  const k = (8 * h) / 720; // up to ~8 px of blur at 720p, the same look at any size
  (uni(pass, 'step').value as THREE.Vector2).set(axis === 'x' ? k / w : 0, axis === 'y' ? k / h : 0);
  uni(pass, 'amount').value = amount;
  uni(pass, 'focus').value = focus;
  pass.enabled = amount > 0.001;
}

/** The look's colour grade, vignette and grain (and night vision's phosphor and scan lines). */
export function gradePass(): ShaderPass {
  return new ShaderPass({
    name: 'PhotoGrade',
    uniforms: {
      tDiffuse: { value: null },
      size: { value: new THREE.Vector2(1, 1) },
      tint: { value: new THREE.Vector3(1, 1, 1) },
      saturation: { value: 1 },
      contrast: { value: 1 },
      lift: { value: 0 },
      vignette: { value: 0 },
      grain: { value: 0 },
      night: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform vec2 size; uniform vec3 tint;
      uniform float saturation, contrast, lift, vignette, grain, night; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        if (night > 0.5) {
          float n = clamp(pow(l, 0.6) * 1.6, 0.0, 1.0);
          c = vec3(0.16, 1.0, 0.3) * n + vec3(0.01, 0.06, 0.02);
          c *= 0.86 + 0.14 * step(0.5, fract(vUv.y * size.y / 3.0));
        } else {
          c = mix(vec3(l), c, saturation) * tint;
          c = (c - 0.5) * contrast + 0.5;
          c = c * (1.0 - lift) + lift;
        }
        vec2 d = vUv - 0.5;
        d.x *= size.x / size.y;
        c *= 1.0 - vignette * smoothstep(0.3, 0.95, length(d));
        c += (hash(floor(vUv * size)) - 0.5) * grain;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`,
  });
}

/** Sets the grade pass to a look; it's off for the plain look (no pass, no cost). */
export function setGrade(pass: ShaderPass, g: Grade, w: number, h: number): void {
  (uni(pass, 'size').value as THREE.Vector2).set(w, h);
  (uni(pass, 'tint').value as THREE.Vector3).set(...g.tint);
  for (const k of ['saturation', 'contrast', 'lift', 'vignette', 'grain'] as const) uni(pass, k).value = g[k];
  uni(pass, 'night').value = g.nightVision ? 1 : 0;
}
