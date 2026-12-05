/**
 * The service worker's entry (B55, ADR 0060), built apart into `dist/sw.js` by `tools/build/swPlugin.ts`,
 * which fills in the version and the list of files. The logic is in `swCore.ts`.
 */
import { activate, install, respond, route, type PrecacheEntry, type SwEnv } from './swCore';

declare const __SW_VERSION__: string;
declare const __SW_PRECACHE__: PrecacheEntry[];

/** The parts of the worker's global scope used here (the DOM lib has no worker types). */
interface WaitEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEvent extends WaitEvent {
  request: Request;
  respondWith(r: Promise<Response>): void;
}
interface WorkerScope {
  location: Location;
  caches: CacheStorage;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', fn: (e: WaitEvent) => void): void;
  addEventListener(type: 'fetch', fn: (e: FetchEvent) => void): void;
}

const scope = self as unknown as WorkerScope;
const env: SwEnv = {
  caches: scope.caches,
  fetch: (input, init) => fetch(input, init),
  base: new URL('./', scope.location.href).href,
  skipWaiting: () => scope.skipWaiting(),
  claim: () => scope.clients.claim(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
};

scope.addEventListener('install', (e) => e.waitUntil(install(env, __SW_VERSION__, __SW_PRECACHE__)));
scope.addEventListener('activate', (e) => e.waitUntil(activate(env, __SW_VERSION__)));
scope.addEventListener('fetch', (e) => {
  if (route(e.request, env.base)) e.respondWith(respond(env, __SW_VERSION__, e.request));
});
