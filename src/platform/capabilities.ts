/** What the game requires from the browser (BUILD_PLAN.md §5.13). */
export interface CapabilityProbe {
  webgl2: boolean;
  indexedDB: boolean;
}

export type CapabilityResult = { ok: true } | { ok: false; reason: string };

export function evaluateCapabilities(probe: CapabilityProbe): CapabilityResult {
  if (!probe.webgl2) return { ok: false, reason: 'Last Light needs WebGL 2. Please update your browser or enable hardware acceleration.' };
  if (!probe.indexedDB)
    return { ok: false, reason: 'Last Light needs browser storage (IndexedDB) to save your game. Private browsing may block it.' };
  return { ok: true };
}

export function probeBrowser(): CapabilityProbe {
  const canvas = document.createElement('canvas');
  return { webgl2: !!canvas.getContext('webgl2'), indexedDB: typeof indexedDB !== 'undefined' };
}
