/**
 * Where save bytes live (B21). The game keeps one slot with its backup: `write` replaces the main
 * save and keeps the one it replaced as the backup, in one transaction, so a crash mid-write never
 * leaves neither.
 */
export interface SaveBackend {
  read(which: 'main' | 'backup'): Promise<Uint8Array | null>;
  /** The new main save; the old main becomes the backup (atomically), unless `keepBackup` (the old main is bad). */
  write(bytes: Uint8Array, keepBackup?: boolean): Promise<void>;
  /** Forgets both (New game): this slot only, other maps' saves stay (B52). */
  clear(): Promise<void>;
}

/** In memory (tests, and browsers without IndexedDB: the game still runs, nothing persists). */
export function memoryBackend(): SaveBackend & { slots: Map<string, Uint8Array> } {
  const slots = new Map<string, Uint8Array>();
  return {
    slots,
    read: async (which) => slots.get(which) ?? null,
    write: async (bytes, keepBackup = false) => {
      const old = slots.get('main');
      if (old && !keepBackup) slots.set('backup', old);
      slots.set('main', bytes);
    },
    clear: async () => slots.clear(),
  };
}

const DB = 'last-light';
const STORE = 'slots';

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'));
  });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
  });
}

/**
 * IndexedDB (BUILD_PLAN §5.16): database `last-light`, store `slots`. Each map has its own slot (B52):
 * Pinewood's is `slot-1` (as before), another map's `<map>-1`.
 */
export async function idbBackend(slot = 'slot-1'): Promise<SaveBackend> {
  const KEY = (which: 'main' | 'backup') => `${slot}/${which}`;
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const db = await request(open);
  return {
    read: async (which) => {
      const v = await request(db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY(which)));
      return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null;
    },
    write: async (bytes, keepBackup = false) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const old = store.get(KEY('main'));
      old.onsuccess = () => {
        if (old.result && !keepBackup) store.put(old.result, KEY('backup'));
        store.put(bytes, KEY('main'));
      };
      await done(tx);
    },
    clear: async () => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      store.delete(KEY('main'));
      store.delete(KEY('backup'));
      await done(tx);
    },
  };
}
