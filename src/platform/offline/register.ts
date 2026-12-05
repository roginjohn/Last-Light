/**
 * Offline-ready app (B55, ADR 0060): the page registers `sw.js` once the game is up, so the worker's
 * downloads don't compete with startup. `?nosw` turns it off and removes a worker already installed
 * (a way out if a cached build ever misbehaves). Development builds have no worker.
 */
export interface SwContainer {
  register(url: string): Promise<unknown>;
  getRegistrations(): Promise<readonly { unregister(): Promise<boolean> }[]>;
}

export async function setupOffline(
  sw: SwContainer | undefined,
  params: URLSearchParams,
  prod: boolean,
): Promise<'registered' | 'removed' | 'off'> {
  if (!sw || !prod) return 'off';
  if (params.has('nosw')) {
    for (const r of await sw.getRegistrations()) await r.unregister();
    return 'removed';
  }
  await sw.register('./sw.js');
  return 'registered';
}

/** The parts of `navigator.serviceWorker` the update watch uses. */
export interface UpdateContainer {
  readonly controller: unknown;
  readonly ready: Promise<{ update(): Promise<unknown> }>;
  addEventListener(type: 'controllerchange', fn: () => void): void;
}

/** How often a long session asks the server for a new version. */
export const UPDATE_EVERY_MS = 60 * 60 * 1000;

/**
 * B58 (ADR 0063): tells the page when a new version has taken over. The worker installs a deploy in
 * the background and takes over at once (B55), so a page that already had a worker sees the
 * controller change: that's an update, and `onReady` runs (the Save page offers a restart). The
 * first install has no worker before it, so it says nothing. An installed app can stay open for
 * days, so it checks for a new version every hour too.
 */
export function watchForUpdate(
  sw: UpdateContainer,
  onReady: () => void,
  every: (fn: () => void, ms: number) => unknown = setInterval,
): void {
  const updating = sw.controller !== null && sw.controller !== undefined;
  let told = false;
  sw.addEventListener('controllerchange', () => {
    if (!updating || told) return;
    told = true;
    onReady();
  });
  void sw.ready.then((reg) => every(() => void reg.update().catch(() => undefined), UPDATE_EVERY_MS)).catch(() => undefined);
}
