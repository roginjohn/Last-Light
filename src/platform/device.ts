/** Hints about the device, used to choose a starting quality tier (BUILD_PLAN.md §5.1). */
export interface DeviceProfile {
  cores: number;
  memoryGB: number;
  mobile: boolean;
  /** Unmasked GPU renderer string when the browser exposes it, else "". */
  gpu: string;
}

export function probeDevice(): DeviceProfile {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch {
    /* some browsers block this; the tier falls back to other hints */
  }
  return {
    cores: nav.hardwareConcurrency || 4,
    memoryGB: nav.deviceMemory ?? 4,
    mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(nav.userAgent)),
    gpu,
  };
}

/** Layout size classes (MOBILE_PLAN §5.1): the UI picks its layout from these, never gameplay. */
export type SizeClass = 'phone-landscape' | 'phone-portrait' | 'tablet' | 'desktop';

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Layout {
  sizeClass: SizeClass;
  width: number;
  height: number;
  portrait: boolean;
  /** The main pointer is a finger (phones, tablets). */
  coarse: boolean;
  /** Safe-area insets in CSS px (notch / Dynamic Island / home indicator). */
  safe: Insets;
  /** Safari on an iPhone or iPad, not opened from the home screen: Add to Home Screen would help (M2). */
  canAddToHome: boolean;
}

/** A phone is anything whose short side is at most this many CSS px (largest iPhone: 440). */
const PHONE_SHORT_SIDE = 500;

/** Pure size-class rule. `force` comes from `?device=phone|tablet|desktop`. */
export function classify(width: number, height: number, coarse: boolean, force?: string | null): SizeClass {
  const portrait = height > width;
  const phone = force === 'phone' || (!force && coarse && Math.min(width, height) <= PHONE_SHORT_SIDE);
  if (phone) return portrait ? 'phone-portrait' : 'phone-landscape';
  if (force === 'tablet' || (!force && coarse)) return 'tablet';
  return 'desktop';
}

/** Reads the safe-area insets the browser reports (`env(safe-area-inset-*)`), via a probe element. */
function readSafeArea(): Insets {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const px = (v: string) => Number.parseFloat(v) || 0;
  const out = { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
  probe.remove();
  return out;
}

/** iOS Safari in a browser tab (not a home-screen web app). iPads report a Mac with touch. */
function canAddToHome(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  return ios && !standalone;
}

export function measureLayout(force?: string | null): Layout {
  const vv = window.visualViewport;
  const width = Math.round(vv?.width ?? window.innerWidth),
    height = Math.round(vv?.height ?? window.innerHeight);
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? navigator.maxTouchPoints > 0;
  return {
    sizeClass: classify(width, height, coarse, force),
    width,
    height,
    portrait: height > width,
    coarse,
    safe: readSafeArea(),
    canAddToHome: canAddToHome(),
  };
}

/**
 * Calls `onChange` with a fresh layout whenever the window, the visual viewport (Safari's toolbars)
 * or the orientation changes, at most once per animation frame. Returns a function that stops it.
 */
export function watchLayout(onChange: (l: Layout) => void, force?: string | null): () => void {
  let queued = 0;
  const update = () => {
    if (queued) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      onChange(measureLayout(force));
    });
  };
  const vv = window.visualViewport;
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  vv?.addEventListener('resize', update);
  return () => {
    cancelAnimationFrame(queued);
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    vv?.removeEventListener('resize', update);
  };
}
