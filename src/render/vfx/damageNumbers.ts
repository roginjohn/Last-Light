import * as THREE from 'three';

interface Num {
  el: HTMLElement;
  value: HTMLElement;
  tag: HTMLElement;
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
}

const LIFE = 0.8;
/** Number → string, cached so repeated values don't allocate. */
const TEXT: string[] = [];
const textOf = (n: number): string => (TEXT[n] ??= `\u2212${n}`);

/**
 * Floating damage numbers (B08): a fixed pool of DOM labels projected from world positions. The
 * oldest is reused when they're all busy. The HUD (B11) restyles them; the setting turns them off.
 */
export class DamageNumbers {
  private readonly nums: Num[] = [];
  private readonly v = new THREE.Vector3();
  private next = 0;

  constructor(root: HTMLElement, size = 24) {
    for (let i = 0; i < size; i++) {
      const el = document.createElement('div');
      el.className = 'damage-number';
      el.style.cssText =
        'position:absolute;left:0;top:0;pointer-events:none;text-align:center;font:800 16px/1 Outfit,system-ui,sans-serif;' +
        'color:#fff;text-shadow:0 2px 3px rgba(0,0,0,.75),0 0 6px rgba(0,0,0,.45);opacity:0;will-change:transform,opacity';
      const value = el.appendChild(document.createElement('span'));
      const tag = el.appendChild(document.createElement('small'));
      tag.textContent = 'CRITICAL';
      tag.style.cssText = 'display:none;font:800 11px/1.3 Outfit,system-ui,sans-serif;letter-spacing:2px;color:#ffcf4a';
      root.appendChild(el);
      this.nums.push({ el, value, tag, x: 0, y: 0, z: 0, age: LIFE, life: LIFE });
    }
  }

  spawn(x: number, y: number, z: number, value: number, crit: boolean): void {
    const n = this.nums[this.next]!;
    this.next = (this.next + 1) % this.nums.length;
    n.x = x;
    n.y = y;
    n.z = z;
    n.age = 0;
    n.life = crit ? LIFE * 1.3 : LIFE;
    // Mockup 16: "−38" with CRITICAL under it for crits.
    n.value.textContent = textOf(Math.max(1, Math.round(value)));
    n.el.style.fontSize = crit ? '34px' : '18px';
    n.tag.style.display = crit ? 'block' : 'none';
  }

  update(dt: number, camera: THREE.Camera, width: number, height: number): void {
    for (const n of this.nums) {
      if (n.age >= n.life) continue;
      n.age += dt;
      const t = Math.min(1, n.age / n.life);
      this.v.set(n.x, n.y + 0.6 * t, n.z).project(camera);
      const sx = (this.v.x * 0.5 + 0.5) * width,
        sy = (-this.v.y * 0.5 + 0.5) * height;
      n.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-50%)`;
      n.el.style.opacity = t >= 1 || this.v.z > 1 ? '0' : (1 - t * t).toFixed(2);
    }
  }

  /** Labels currently showing (tests and the debug overlay). */
  get active(): number {
    return this.nums.filter((n) => n.age < n.life).length;
  }

  get size(): number {
    return this.nums.length;
  }

  dispose(): void {
    for (const n of this.nums) n.el.remove();
  }
}
