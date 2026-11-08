import type { CDPSession, Page } from '@playwright/test';

/** Game stats as the debug hook reports them (the subset the mobile tests read). */
export interface Stats {
  tick: number;
  paused: boolean;
  tier: string;
  focus: { x: number; z: number };
  camera: { mode: string; distance: number; yaw: number };
  debug: Record<string, number | string | boolean>;
}

export async function stats(page: Page): Promise<Stats> {
  await page.waitForFunction(() => '__lastLight' in window);
  return page.evaluate(() => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats());
}

/** Waits until the sim has advanced `n` ticks past now. */
export async function ticks(page: Page, n: number): Promise<void> {
  const t0 = (await stats(page)).tick;
  await page.waitForFunction((t) => (window as unknown as { __lastLight: { stats: () => Stats } }).__lastLight.stats().tick >= t, t0 + n, {
    timeout: 60_000,
  });
}

type Pt = [x: number, y: number, id: number];

/**
 * Real multi-touch through the DevTools protocol (Chromium): every call sends the full list of
 * fingers still down, as a touchscreen would. WebKit has no such protocol; its tests use single taps.
 */
export class Fingers {
  private constructor(private readonly cdp: CDPSession) {}

  static async on(page: Page): Promise<Fingers> {
    return new Fingers(await page.context().newCDPSession(page));
  }

  send(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: Pt[]): Promise<unknown> {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
  }

  /** Drags one finger from a to b in `steps`, keeping `others` held. */
  async drag(a: [number, number], b: [number, number], id = 1, steps = 8, others: Pt[] = []): Promise<void> {
    await this.send('touchStart', [...others, [a[0], a[1], id]]);
    for (let i = 1; i <= steps; i++)
      await this.send('touchMove', [...others, [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps, id]]);
  }
}

/** The page's viewport size (the mobile projects always set one). */
export function viewport(page: Page): { width: number; height: number } {
  const v = page.viewportSize();
  if (!v) throw new Error('no viewport');
  return v;
}

/** The centre of an element, for touches. */
export async function centre(page: Page, selector: string): Promise<[number, number]> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} is not laid out`);
  return [box.x + box.width / 2, box.y + box.height / 2];
}

export interface AuditProblem {
  control: string;
  problem: string;
}

/**
 * The hit-target audit (MOBILE_PLAN §7.1): every visible interactive element in the UI must be at
 * least `min` CSS px both ways, fully on screen, and the topmost thing at its centre (not covered).
 * Interactive elements must not overlap each other. Returns the problems found (empty = pass).
 */
export async function auditTargets(page: Page, min = 44): Promise<AuditProblem[]> {
  return page.evaluate((min) => {
    const sel = '#ui button:not([disabled]), #ui input:not([disabled]), #ui [role=radio], #ui [role=switch], #ui [data-touch-action]';
    const els = [...new Set(document.querySelectorAll<HTMLElement>(sel))].filter((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.pointerEvents !== 'none';
    });
    const name = (e: HTMLElement) =>
      e.getAttribute('aria-label') || e.dataset.touchAction || e.textContent?.trim().slice(0, 24) || e.tagName;
    const out: { control: string; problem: string }[] = [];
    const rects = els.map((e) => e.getBoundingClientRect());
    const overlaps = (r: DOMRect, o: DOMRect) =>
      Math.min(r.right, o.right) - Math.max(r.left, o.left) > 1 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 1;
    const nested = (a: HTMLElement, b: HTMLElement) => a.contains(b) || b.contains(a);
    const own = (e: HTMLElement, r: DOMRect): string[] => {
      const p: string[] = [];
      if (r.width < min - 0.5 || r.height < min - 0.5) p.push(`${Math.round(r.width)}×${Math.round(r.height)} < ${min}`);
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) p.push('off screen');
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && hit !== e && !e.contains(hit)) p.push(`covered by ${hit.className || hit.tagName}`);
      return p;
    };
    els.forEach((e, i) => {
      const r = rects[i] as DOMRect;
      for (const problem of own(e, r)) out.push({ control: name(e), problem });
      for (let j = i + 1; j < els.length; j++) {
        const o = els[j] as HTMLElement;
        if (overlaps(r, rects[j] as DOMRect) && !nested(e, o)) out.push({ control: name(e), problem: `overlaps ${name(o)}` });
      }
    });
    return out;
  }, min);
}
