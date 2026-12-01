import { capture, check, exportText, idbBackend, importBytes, memoryBackend, restore, SaveStore } from '../save';
import { getCombat } from '../sim/combat';
import type { Content } from '../content';
import { NEXT_RUN } from '../sim/run';
import { playerOf } from '../sim/player';
import type { Simulation } from '../sim/simulation';
import { getClock } from '../sim/time';
import { EN_MENUS } from '../ui/strings/enMenus';
import type { HudStore } from '../ui/store';

const S = EN_MENUS.saves;
/** Autosave this often while it's safe (real seconds), besides dusk, the start of each day and leaving the page. */
const EVERY = 120;

/**
 * Saves in the game (B21, ADR 0024): one slot in IndexedDB with a backup.
 * - **On boot** the slot loads into the new game before its first tick (the backup if the slot is damaged).
 * - **Autosave** at safe points only: when dusk falls, when a new day starts (after the dawn report),
 *   every two minutes of day or dusk, and when the page is hidden. Never at night, at dawn, or while
 *   Rook is down: a save restores a quiet moment, not a fight.
 * - The pause menu's Save page: when it last saved, Save now, Export, Import and New game.
 */
export class GameSaves {
  private last = 0;
  /** New game or an import is replacing the save and reloading: no more writes from this page (leaving it would autosave). */
  private closing = false;
  /** The write under way, if any (a replace waits for it, so it can't land afterwards). */
  private pending: Promise<unknown> = Promise.resolve();
  private readonly stop: (() => void)[] = [];

  private constructor(
    private readonly store: SaveStore,
    private readonly sim: Simulation,
    private readonly content: Content,
    private readonly night: string,
    private readonly seed: string | number,
    private readonly hud: HudStore,
  ) {}

  /** Opens the slot (in memory where IndexedDB isn't available: the game runs, nothing persists). */
  static async open(sim: Simulation, content: Content, night: string, seed: string | number, hud: HudStore): Promise<GameSaves> {
    let backend;
    try {
      backend = await idbBackend();
    } catch {
      backend = memoryBackend();
    }
    return new GameSaves(new SaveStore(backend), sim, content, night, seed, hud);
  }

  /** Loads the slot into the game (call before its first tick). Returns whether a save was continued. */
  async load(): Promise<boolean> {
    const r = await this.store.load(this.sim, { night: this.night });
    if (r.file) restore(this.sim, r.file);
    this.last = r.file ? Date.parse(r.file.savedAt) || Date.now() : 0;
    this.status(r.from === 'backup' ? S.fromBackup : r.problem && !r.file ? S.unreadable : null);
    return !!r.file;
  }

  /** Why it can't save right now (or null): only at quiet moments. */
  private unsafe(): string | null {
    const phase = getClock(this.sim)?.phase();
    if (phase === 'night' || phase === 'dawn') return S.notNow.night ?? null;
    const p = playerOf(this.sim);
    if (p && getCombat(this.sim, this.content).isDead(p.eid)) return S.notNow.down ?? null;
    return null;
  }

  async save(): Promise<boolean> {
    if (this.closing || this.unsafe()) return false;
    const day = getClock(this.sim)?.day() ?? 1;
    try {
      this.pending = this.store.write(capture(this.sim, { night: this.night, seed: this.seed, day }));
      await this.pending;
    } catch {
      this.status(S.failed);
      return false;
    }
    this.last = Date.now();
    this.status(null);
    return true;
  }

  /** Autosave: dusk and each new day, every two minutes, and when the page goes away. */
  start(): void {
    // Ask the browser to keep the save: without this, phone browsers may clear a site's data when
    // storage runs short or the site isn't visited for a while. It may say no; the game plays on.
    try {
      void navigator.storage?.persist?.().catch(() => {});
    } catch {
      /* not available here */
    }
    const off = this.sim.events.on('time/phase', (e) => {
      if (e.phase === 'dusk' || e.phase === 'day') void this.save();
    });
    const timer = setInterval(() => {
      if (Date.now() - this.last >= EVERY * 1000) void this.save();
      else this.status(null); // refresh "saved n min ago" and whether Save now works
    }, 15_000);
    const hide = () => {
      if (document.visibilityState === 'hidden') void this.save();
    };
    document.addEventListener('visibilitychange', hide);
    this.stop.push(
      off,
      () => clearInterval(timer),
      () => document.removeEventListener('visibilitychange', hide),
    );
    this.hud.actions.saves = {
      save: () => void this.save(),
      exportFile: () => this.exportFile(),
      importFile: (f) => void this.importFile(f),
      newGame: (run) =>
        void this.replace(async () => {
          try {
            if (run) localStorage.setItem(NEXT_RUN, JSON.stringify(run));
          } catch {
            /* storage refused: it starts a Campaign */
          }
          await this.store.clear();
        }),
    };
    this.status(null);
  }

  private status(problem: string | null): void {
    const prev = this.hud.saves.peek();
    this.hud.saves.value = {
      savedAt: this.last || null,
      day: getClock(this.sim)?.day() ?? 1,
      blocked: this.unsafe(),
      problem: problem ?? prev?.problem ?? null,
    };
  }

  /** Downloads the game as a save file. */
  private exportFile(): void {
    const day = getClock(this.sim)?.day() ?? 1;
    const blob = new Blob([exportText(capture(this.sim, { night: this.night, seed: this.seed, day }))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `last-light-day-${day}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** Reads a save file, checks it, makes it the slot's save (the current one becomes the backup) and restarts into it. */
  private async importFile(file: File): Promise<void> {
    try {
      const raw = await importBytes(new Uint8Array(await file.arrayBuffer()));
      const r = check(this.sim, raw, { night: this.night });
      if (!('file' in r)) return this.status(S.importBad(r.error));
      await this.replace(() => this.store.write(r.file));
    } catch {
      this.status(S.importBad(S.notASave));
    }
  }

  /** Replaces the slot (new game, import) and restarts into it, with autosave off so leaving can't write the old game back. */
  private async replace(change: () => Promise<void>): Promise<void> {
    this.closing = true;
    this.dispose();
    await this.pending.catch(() => undefined);
    await change();
    location.reload();
  }

  dispose(): void {
    for (const s of this.stop.splice(0)) s();
  }
}
