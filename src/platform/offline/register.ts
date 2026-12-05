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
