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
