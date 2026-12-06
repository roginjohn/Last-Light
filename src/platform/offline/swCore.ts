/**
 * The service worker's logic (B55, ADR 0060): an offline-ready app without a library.
 *
 * - **Install:** every file of the build goes into this version's cache (`ll-<version>`). A file whose
 *   revision is unchanged is copied from an older cache, so an update downloads only what changed.
 *   The core (page, code, styles, icons) must all arrive or the install fails and the old version
 *   stays; audio is best effort and otherwise caches the first time it plays.
 * - **Pages:** network first, so a deploy shows on the next launch; offline, or after `NAV_TIMEOUT_MS`
 *   on a dead connection, the cached page of this version (whose code is all in the same cache).
 * - **Everything else on this origin:** cache first, then the network (and the answer is kept).
 * - **Activate:** this version and the one before it are kept. A tab still running the old version
 *   may load one of its lazy chunks after the update; that chunk is in the old cache.
 *
 * Everything the worker touches comes in through `SwEnv`, so tests drive it with fakes.
 */

/** One file to precache: its path (relative to the worker) and a hash of its bytes. */
export interface PrecacheEntry {
  url: string;
  rev: string;
  /** Not needed to start: a failed download doesn't fail the install. */
  optional?: boolean;
}

export interface SwEnv {
  caches: CacheStorage;
  fetch(input: RequestInfo, init?: RequestInit): Promise<Response>;
  /** The worker's own URL's directory, e.g. https://example.com/ (the scope). */
  base: string;
  skipWaiting(): Promise<void>;
  claim(): Promise<void>;
  setTimeout(fn: () => void, ms: number): unknown;
}

const PREFIX = 'll-';
const REV = 'x-ll-rev';
export const NAV_TIMEOUT_MS = 4000;
/** Our files don't vary: a module script's Origin header (Vary: Origin) mustn't miss the cache. */
const MATCH: CacheQueryOptions = { ignoreVary: true };

export const cacheName = (version: string) => PREFIX + version;

/** Copies a response with its revision stamped on, so a later install can tell it's unchanged. */
async function stamp(res: Response, rev: string): Promise<Response> {
  const headers = new Headers(res.headers);
  headers.set(REV, rev);
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers });
}

export async function install(env: SwEnv, version: string, entries: readonly PrecacheEntry[]): Promise<void> {
  const cache = await env.caches.open(cacheName(version));
  const one = async (e: PrecacheEntry) => {
    const url = new URL(e.url, env.base).href;
    const old = await env.caches.match(url, MATCH);
    if (old && old.headers.get(REV) === e.rev) return cache.put(url, old);
    const res = await env.fetch(url, { cache: 'reload' });
    if (!res.ok) throw new Error(`precache ${e.url}: ${res.status}`);
    await cache.put(url, await stamp(res, e.rev));
  };
  await Promise.all(entries.filter((e) => !e.optional).map(one));
  await Promise.all(entries.filter((e) => e.optional).map((e) => one(e).catch(() => undefined)));
  await env.skipWaiting();
}

/** Keeps this version's cache and the newest other one; drops the rest of ours (never anyone else's). */
export async function activate(env: SwEnv, version: string): Promise<void> {
  const mine = cacheName(version);
  const ours = (await env.caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== mine);
  const keep = ours[ours.length - 1]; // keys() lists caches in the order they were made
  await Promise.all(ours.filter((k) => k !== keep).map((k) => env.caches.delete(k)));
  await env.claim();
}

/** What the worker does with a request: null leaves it to the browser. */
export function route(req: Request, base: string): 'page' | 'file' | null {
  if (req.method !== 'GET') return null;
  const url = new URL(req.url);
  if (url.origin !== new URL(base).origin) return null;
  if (url.pathname.startsWith(new URL('about/', base).pathname)) return null; // the landing page (B60) is a plain web page
  if (req.mode === 'navigate') return 'page';
  if (req.headers.has('range')) return null; // partial content can't go in a cache
  if (url.pathname.endsWith('/sw.js')) return null;
  return 'file';
}

export async function respond(env: SwEnv, version: string, req: Request): Promise<Response> {
  return route(req, env.base) === 'page' ? page(env, version, req) : file(env, version, req);
}

async function page(env: SwEnv, version: string, req: Request): Promise<Response> {
  const cached = () => env.caches.open(cacheName(version)).then((c) => c.match(new URL('index.html', env.base).href, MATCH));
  const net = env.fetch(req);
  net.catch(() => undefined); // a late failure after the cached page went out isn't an error
  const timeout = new Promise<'timeout'>((r) => env.setTimeout(() => r('timeout'), NAV_TIMEOUT_MS));
  try {
    const first = await Promise.race([net, timeout]);
    if (first !== 'timeout') return first;
    // A connection that hangs: the cached page if there is one, else keep waiting.
    return (await cached()) ?? (await net);
  } catch (err) {
    const hit = await cached();
    if (hit) return hit;
    throw err;
  }
}

async function file(env: SwEnv, version: string, req: Request): Promise<Response> {
  const hit = await env.caches.match(req, MATCH);
  if (hit) return hit;
  const res = await env.fetch(req);
  if (res.ok && res.type === 'basic') {
    const copy = res.clone();
    void env.caches
      .open(cacheName(version))
      .then((c) => c.put(req, copy))
      .catch(() => undefined);
  }
  return res;
}
