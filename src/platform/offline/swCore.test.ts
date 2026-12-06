import { describe, expect, it } from 'vitest';
import { activate, cacheName, install, NAV_TIMEOUT_MS, respond, route, type SwEnv } from './swCore';

const BASE = 'https://game.test/';

/** An in-memory CacheStorage: enough of the API for the worker. */
function fakeCaches() {
  const store = new Map<string, Map<string, Response>>();
  const key = (r: RequestInfo) => (typeof r === 'string' ? r : r.url);
  const open = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name) as Map<string, Response>;
    return {
      put: async (r: RequestInfo, res: Response) => void m.set(key(r), res),
      match: async (r: RequestInfo) => m.get(key(r))?.clone(),
      keys: async () => [...m.keys()],
    };
  };
  const caches = {
    open: async (name: string) => open(name),
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
    has: async (name: string) => store.has(name),
    match: async (r: RequestInfo) => {
      for (const m of store.values()) {
        const hit = m.get(key(r));
        if (hit) return hit.clone();
      }
      return undefined;
    },
  };
  return { caches: caches as unknown as CacheStorage, store };
}

function basic(body: string, status = 200): Response {
  const res = new Response(body, { status });
  Object.defineProperty(res, 'type', { value: 'basic' });
  return res;
}

function env(net: (url: string) => Promise<Response>) {
  const { caches, store } = fakeCaches();
  const fetched: string[] = [];
  const timers: (() => void)[] = [];
  const e: SwEnv = {
    caches,
    base: BASE,
    fetch: (input) => {
      const url = typeof input === 'string' ? input : input.url;
      fetched.push(url);
      return net(url);
    },
    skipWaiting: async () => undefined,
    claim: async () => undefined,
    setTimeout: (fn) => timers.push(fn),
  };
  return { e, store, fetched, timers };
}

const ENTRIES = [
  { url: 'index.html', rev: 'i1' },
  { url: 'assets/game-a.js', rev: 'a1' },
  { url: 'audio/hit-1.m4a', rev: 'h1', optional: true },
];

describe('service worker (B55, offline-ready)', () => {
  it('install caches every file of the build under this version', async () => {
    const { e, store } = env(async (url) => basic(`body of ${url}`));
    await install(e, 'v1', ENTRIES);
    const cache = store.get(cacheName('v1'));
    expect([...(cache?.keys() ?? [])].sort()).toEqual([`${BASE}assets/game-a.js`, `${BASE}audio/hit-1.m4a`, `${BASE}index.html`]);
  });

  it('a missing core file fails the install (the old version stays); a missing sound does not', async () => {
    const broken = env(async (url) => basic('x', url.endsWith('game-a.js') ? 404 : 200));
    await expect(install(broken.e, 'v1', ENTRIES)).rejects.toThrow(/game-a\.js/);
    const quiet = env(async (url) => (url.endsWith('.m4a') ? Promise.reject(new Error('offline')) : basic('x')));
    await expect(install(quiet.e, 'v1', ENTRIES)).resolves.toBeUndefined();
  });

  it('an update downloads only the files whose revision changed', async () => {
    const { e, fetched } = env(async (url) => basic(`body of ${url}`));
    await install(e, 'v1', ENTRIES);
    fetched.length = 0;
    await install(e, 'v2', [{ url: 'index.html', rev: 'i2' }, ...ENTRIES.slice(1)]);
    expect(fetched).toEqual([`${BASE}index.html`]);
  });

  it('activate keeps this version and the one before it, and leaves other caches alone', async () => {
    const { e, store } = env(async () => basic('x'));
    for (const v of ['v1', 'v2', 'v3']) await e.caches.open(cacheName(v));
    await e.caches.open('someone-else');
    await activate(e, 'v3');
    expect([...store.keys()]).toEqual([cacheName('v2'), cacheName('v3'), 'someone-else']);
  });

  it('routes pages and same-origin files; leaves posts, other sites, partial requests and itself alone', () => {
    const nav = new Request(`${BASE}?seed=7`);
    Object.defineProperty(nav, 'mode', { value: 'navigate' });
    expect(route(nav, BASE)).toBe('page');
    expect(route(new Request(`${BASE}assets/game-a.js`), BASE)).toBe('file');
    expect(route(new Request(`${BASE}save`, { method: 'POST' }), BASE)).toBeNull();
    expect(route(new Request('https://elsewhere.test/x.js'), BASE)).toBeNull();
    expect(route(new Request(`${BASE}audio/a.m4a`, { headers: { range: 'bytes=0-' } }), BASE)).toBeNull();
    expect(route(new Request(`${BASE}about/shots/home-day.jpg`), BASE)).toBeNull(); // the landing page (B60)
    expect(route(new Request(`${BASE}sw.js`), BASE)).toBeNull();
  });

  it('files come from the cache first; a miss goes to the network and is kept', async () => {
    let online = true;
    const { e, fetched } = env(async (url) => (online ? basic(`net ${url}`) : Promise.reject(new TypeError('offline'))));
    await install(e, 'v1', ENTRIES);
    fetched.length = 0;
    const hit = await respond(e, 'v1', new Request(`${BASE}assets/game-a.js`));
    expect(await hit.text()).toBe(`net ${BASE}assets/game-a.js`);
    expect(fetched).toEqual([]);
    await respond(e, 'v1', new Request(`${BASE}assets/late-b.js`));
    await new Promise((r) => setTimeout(r, 0)); // the copy goes in after the answer
    online = false;
    expect(await (await respond(e, 'v1', new Request(`${BASE}assets/late-b.js`))).text()).toBe(`net ${BASE}assets/late-b.js`);
  });

  it('pages: the network when it answers, the cached page offline or when the connection hangs', async () => {
    let mode: 'online' | 'offline' | 'hang' = 'online';
    const { e, timers } = env((url) =>
      mode === 'online'
        ? Promise.resolve(basic(`fresh ${url}`))
        : mode === 'offline'
          ? Promise.reject(new TypeError('offline'))
          : new Promise(() => undefined),
    );
    await install(e, 'v1', ENTRIES);
    const nav = () => {
      const r = new Request(`${BASE}?seed=7`);
      Object.defineProperty(r, 'mode', { value: 'navigate' });
      return r;
    };
    expect(await (await respond(e, 'v1', nav())).text()).toBe(`fresh ${BASE}?seed=7`);
    mode = 'offline';
    expect(await (await respond(e, 'v1', nav())).text()).toBe(`fresh ${BASE}index.html`); // the install's copy
    mode = 'hang';
    const answer = respond(e, 'v1', nav());
    await new Promise((r) => setTimeout(r, 0));
    timers.at(-1)?.(); // NAV_TIMEOUT_MS passes
    expect(NAV_TIMEOUT_MS).toBeGreaterThan(1000);
    expect(await (await answer).text()).toBe(`fresh ${BASE}index.html`);
  });
});
