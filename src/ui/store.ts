import { signal, type Signal } from '@preact/signals';
import { hashPin, type Settings } from '../core/settings';
import type { FieldGuideView } from './roster/types';
import type { ClockStatus, NightStatus } from './hud/clockText';
import type { BuildView } from './build/types';
import type { CraftActions, CraftView, TrackView } from './crafting/types';
import type { WaveCardView } from './hud/waveTypes';
import type { DawnView, LevelView, ProgressActions, SkillsView } from './progress/types';
import type { RadioView } from './radio/types';
import type { SurvivorsView } from './survivors/types';
import type { TraderActions, TraderView } from './trader/types';
import type { JournalActions, JournalView } from './journal/types';
import type { PhotoActions, PhotoView } from './photo/types';
import type { GarageActions, GarageView } from './garage/types';
import type { VehicleHudView } from './vehicle/types';
import type { EndingView, MapChoice, RunChoice } from './newgame/types';
import type { MapActions, MapView } from './map/types';
import type { FishingView, FishLogView } from './fishing/types';
import type { GardenView } from './farming/types';
import type { InventoryAction, InventoryView } from './inventory/types';
import type { Layout } from '../platform/device';
import type { InputMode } from '../platform/input';
import type { TouchView } from '../platform/touch';
import type { FieldNote, ObjectiveView, TutorialView } from './hud/tutorialTypes';
import type { OpeningView } from './opening/types';

/**
 * UI state as signals (BUILD_PLAN.md §5.17). The game writes facts in (vitals each frame when they
 * change, feed entries on events); components only read, so a change re-renders only what shows it.
 * The UI never touches the simulation.
 */
interface Vitals {
  health: number;
  healthMax: number;
  stamina: number;
  staminaMax: number;
  /** Rook is down (getting up shortly). */
  down: boolean;
}

interface WeaponInfo {
  /** Item id (for the icon). */
  item: string;
  name: string;
  durability: number;
  durabilityMax: number;
  /** A raised ranged weapon (B50): its ammo left in the backpack, and the ammo's name. */
  ammo?: number;
  ammoName?: string;
}

interface FeedItem {
  id: number;
  text: string;
  /** Highlighted suffix, e.g. "+15 XP". */
  accent: string;
  /** Seconds (UI clock) when it was added. */
  at: number;
}

/** Which menu is open over the game, if any. */
type Menu = 'none' | 'settings' | 'warning' | 'inventory' | 'dawn' | 'ending' | 'photo' | 'title' | 'intro';

/** Build mode's buttons and keys (B17). `available` is false without a base (the sandbox). */
interface BuildActions {
  available(): boolean;
  toggle(): void;
  select(id: string): void;
  rotate(): void;
  place(): void;
  upgrade(): void;
  demolish(): void;
}

/** A subtitle for a sound (B56). */
export interface Caption {
  id: number;
  text: string;
  side: -1 | 0 | 1;
  /** Game time it goes. */
  until: number;
}

export interface HudStore {
  vitals: Signal<Vitals>;
  weapon: Signal<WeaponInfo | null>;
  /** The day/night clock (B12), or null in the sandbox (fixed light). */
  clock: Signal<ClockStatus | null>;
  night: Signal<NightStatus | null>;
  feed: Signal<FeedItem[]>;
  /** Context prompt: key and text (e.g. E · Repair wall), or null; `progress` 0..1 fills a bar while holding (B14). */
  prompt: Signal<{ key: string; text: string; detail: string; progress?: number } | null>;
  menu: Signal<Menu>;
  /** Rook's inventory (B13), or null without one. */
  inventory: Signal<InventoryView | null>;
  /**
   * Food and water (B16): values, maxima and how bad each is (0 fine, 1 warning, 2 stamina stopped,
   * 3 empty), and seconds until an infection hurts (0 = hurting, −1 = none). Null without survival.
   */
  needs: Signal<{
    food: number;
    foodMax: number;
    water: number;
    waterMax: number;
    foodLevel: number;
    waterLevel: number;
    infection: number;
  } | null>;
  /** The worn flashlight (B15): on or off, battery charge 0..1 (5% steps) and spare batteries; null when none is worn. */
  light: Signal<{ on: boolean; charge: number; spares: number } | null>;
  /** Build mode (B17): open while not null. */
  build: Signal<BuildView | null>;
  /** The Crafting tab (B18), or null without crafting. Rebuilt only while the inventory is open. */
  craft: Signal<CraftView | null>;
  /** The item pinned with "Track" (B18), shown in the HUD until found or dropped. */
  tracking: Signal<TrackView | null>;
  /** The Radio tab (B25), or null without a radio. Rebuilt only while the inventory is open. */
  radio: Signal<RadioView | null>;
  /** The Trader tab (B41): non-null only while Rook is at Mack's cart. */
  trader: Signal<TraderView | null>;
  /** The Journal tab (B53), or null before the journal loads. Rebuilt only while the inventory is open. */
  journal: Signal<JournalView | null>;
  /** Photo mode's panel (B54), or null while it's closed. */
  photo: Signal<PhotoView | null>;
  /** The Survivors tab (B40), or null before survivors are known about. Rebuilt only while the inventory is open. */
  survivors: Signal<SurvivorsView | null>;
  /** The Garage tab (B34), or null before vehicles are known about. Rebuilt only while the inventory is open. */
  garage: Signal<GarageView | null>;
  /** The vehicle HUD (B35): non-null while Rook drives. */
  vehicle: Signal<VehicleHudView | null>;
  /** The map (B32): the Map tab and the minimap; null without one. Changes often: read it only where it's drawn. */
  map: Signal<MapView | null>;
  /** Whether there's a map (B32): buttons and tabs read this, not `map`, so they don't re-render with it. */
  hasMap: Signal<boolean>;
  /** The tab the menu opens on (B32: M opens the Map tab). */
  menuTab: Signal<string>;
  /** Tonight's forecast at dusk, or the next wave during a gap (B19); null otherwise. */
  waves: Signal<WaveCardView | null>;
  /** Rook's level and XP (B20), or null without progression. */
  level: Signal<LevelView | null>;
  /** The skill trees (B20), rebuilt only while the inventory is open. */
  skills: Signal<SkillsView | null>;
  /** The dawn report (B20): shown (and the game paused) while not null. */
  dawn: Signal<DawnView | null>;
  /** The run's end (B39): rescued, or permadeath; shown (paused) while not null. */
  ending: Signal<EndingView | null>;
  /**
   * Power and traps at home (B23, mockup 14): the generator's fuel (0..1) and whether it runs, the
   * batteries' charge, lights lit of standing, traps armed of standing; each null when there's none.
   */
  base: Signal<{
    fuel: number | null;
    running: boolean;
    charge: number | null;
    lights: readonly [number, number] | null;
    traps: readonly [number, number] | null;
  } | null>;
  /**
   * Scout (B24, mockup 17), or null before he's found: his command and what he's doing, health,
   * bond (level, name, share to the next) and hunger, and lure/fetch cooldowns in seconds.
   */
  scout: Signal<{
    command: string;
    doing: string;
    hp: number;
    hpMax: number;
    level: number;
    bond: string;
    bondShare: number;
    hunger: string;
    hungry: boolean;
    limping: boolean;
    /** Seconds until lure and fetch can be used again (flat, so the card only re-renders when they change). */
    lureIn: number;
    fetchIn: number;
  } | null>;
  /** Fishing (B27, mockup 28): the line's state and the tension bar, or null while not fishing. */
  fishing: Signal<FishingView | null>;
  /** The fish log (B27) for the Character page, or null without fishing. */
  fishLog: Signal<FishLogView | null>;
  /** The field guide (B45) for the Character page, or null without the roster. */
  roster: Signal<FieldGuideView | null>;
  /** Hazard chips under the vitals (B44): cold or hot, toxin, the mask's filter; text ready-made. Null without hazards. */
  hazards: Signal<{ chips: readonly { id: string; text: string; low: boolean }[] } | null>;
  /** The garden bed card (B28) while Rook is at a bed, or null. */
  garden: Signal<GardenView | null>;
  /** Scout's command menu is open (G, or the HUD's Scout button). */
  scoutMenu: Signal<boolean>;
  /** Saves (B21): when it last saved (ms since 1970), why it can't save now, a problem to show; null without saves (test pages). */
  saves: Signal<{
    savedAt: number | null;
    day: number;
    blocked: string | null;
    problem: string | null;
    /** The maps there are (B52): each with its last saved day (null: no save), the one in play marked. */
    maps: MapChoice[];
    /** B58: a new version has been installed while this one runs (the offline worker); Restart picks it up. */
    update: boolean;
    /** B58: whether the browser promised to keep this site's data (null: it can't say). */
    kept: boolean | null;
  } | null>;
  /** Where UI actions go: inventory operations (to the sim), opening menus from on-screen buttons (M1), the flashlight (B15), build mode (B17), crafting (B18). */
  actions: {
    inventory: (a: InventoryAction) => void;
    open: (m: 'inventory' | 'settings' | 'map') => void;
    light: () => void;
    build: BuildActions;
    craft: CraftActions;
    /** Ring the bell (B19): the next wave now. */
    bell: () => void;
    progress: ProgressActions;
    saves: {
      save(): void;
      exportFile(): void;
      importFile(file: File): void;
      /** Starts over on `map` (B52; this map when omitted): only that map's save is deleted. */
      newGame(run?: RunChoice, map?: string): void;
      /** Saves this game and continues `map`'s (B52). */
      switchMap(map: string): void;
      /** B58: saves and reloads into the new version (only when saving is safe). */
      restart(): void;
    };
    /** Scout's commands (B24): `toggle` opens or closes the menu; `command` tells him (and closes it). */
    scout: { toggle(): void; command(c: string): void };
    /** Farming (B28): the seed the next empty bed gets. */
    farming: { choose(crop: string): void };
    /** The map (B32): set or clear the waypoint. */
    map: MapActions;
    /** The Garage (B34): fit and take off parts, start a vehicle from a frame. */
    garage: GarageActions;
    /** The trader (B41): take an offer. */
    trader: TraderActions;
    /** The journal (B53): wear a cosmetic. */
    journal: JournalActions;
    /** Photo mode (B54): open, change, shoot, leave. */
    photo: PhotoActions;
    /** The tutorial (B59): stop it, or start it over. */
    tutorial: { skip(): void; replay(): void };
    /** The opening (B65): Continue from the title, start a new game (setup or the intro), skip the intro. */
    opening: { go(): void; fresh(): void; skip(): void };
  };
  /** Screen size class, orientation and safe areas (M1). */
  layout: Signal<Layout>;
  /** The last input used: touch shows the touch controls (M1). */
  inputMode: Signal<InputMode>;
  /** The floating stick and pressed touch buttons, for drawing. */
  touch: Signal<TouchView>;
  /** Subtitles for sound cues (B56): newest last; `side` is -1 left, 1 right, 0 ahead or at Rook. */
  captions: Signal<readonly Caption[]>;
  /** The Pinewood tutorial's coach card (B59), or null in a game without the tutorial. */
  tutorial: Signal<TutorialView | null>;
  /** The objective line under the clock (B65): what to do next, from the tutorial and then the masts. */
  objective: Signal<ObjectiveView | null>;
  /** The title screen or the intro (B65) while one is up. */
  opening: Signal<OpeningView | null>;
  /** Field notes (B65): the hints shown in this game, for the Journal; and the one on screen now. */
  fieldNotes: Signal<readonly FieldNote[]>;
  hint: Signal<FieldNote | null>;
  /** Rebinding and gamepad (B56): a prompt's default key label → what to show now ("E" → "F", or "A" on a pad). */
  keyLabels: Signal<Readonly<Record<string, string>>>;
  /** Sets a signal only if a field changed (no re-render for identical frames). */
  set<T extends object>(s: Signal<T | null>, value: T | null): void;
  pushFeed(text: string, accent: string, now: number): void;
  /** Drops feed entries older than `ttl` seconds. */
  expireFeed(now: number, ttl?: number): void;
}

const FEED_MAX = 4;

function shallowEqual<T extends object>(a: T | null, b: T | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a) as (keyof T)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

export function createHudStore(): HudStore {
  let nextId = 1;
  const feed = signal<FeedItem[]>([]);
  return {
    vitals: signal<Vitals>({ health: 0, healthMax: 1, stamina: 0, staminaMax: 1, down: false }),
    weapon: signal<WeaponInfo | null>(null),
    clock: signal<ClockStatus | null>(null),
    night: signal<NightStatus | null>(null),
    base: signal(null),
    scout: signal(null),
    scoutMenu: signal(false),
    fishing: signal(null),
    fishLog: signal(null),
    roster: signal(null),
    garden: signal(null),
    hazards: signal(null),
    feed,
    prompt: signal(null),
    menu: signal<Menu>('none'),
    inventory: signal<InventoryView | null>(null),
    light: signal(null),
    needs: signal(null),
    build: signal<BuildView | null>(null),
    craft: signal<CraftView | null>(null),
    tracking: signal<TrackView | null>(null),
    radio: signal<RadioView | null>(null),
    garage: signal<GarageView | null>(null),
    survivors: signal<SurvivorsView | null>(null),
    trader: signal<TraderView | null>(null),
    journal: signal<JournalView | null>(null),
    photo: signal<PhotoView | null>(null),
    vehicle: signal<VehicleHudView | null>(null),
    map: signal<MapView | null>(null),
    hasMap: signal(false),
    menuTab: signal('backpack'),
    waves: signal<WaveCardView | null>(null),
    level: signal<LevelView | null>(null),
    skills: signal<SkillsView | null>(null),
    dawn: signal<DawnView | null>(null),
    ending: signal<EndingView | null>(null),
    saves: signal(null),
    actions: {
      inventory: () => {},
      open: () => {},
      light: () => {},
      build: {
        available: () => false,
        toggle: () => {},
        select: () => {},
        rotate: () => {},
        place: () => {},
        upgrade: () => {},
        demolish: () => {},
      },
      craft: { hold: () => {}, queue: () => {}, cancel: () => {}, learn: () => {}, track: () => {} },
      bell: () => {},
      progress: { perk: () => {}, startDay: () => {} },
      saves: { save: () => {}, exportFile: () => {}, importFile: () => {}, newGame: () => {}, switchMap: () => {}, restart: () => {} },
      scout: { toggle: () => {}, command: () => {} },
      farming: { choose: () => {} },
      map: { waypoint: () => {}, travel: () => {} },
      garage: {
        install: () => {},
        remove: () => {},
        cancel: () => {},
        start: () => {},
        repair: () => {},
        haul: () => {},
        look: () => {},
        name: () => {},
      },
      trader: { trade: () => {} },
      journal: { wear: () => {} },
      photo: { open: () => {}, set: () => {}, capture: () => {}, close: () => {} },
      tutorial: { skip: () => {}, replay: () => {} },
      opening: { go: () => {}, fresh: () => {}, skip: () => {} },
    },
    layout: signal<Layout>({
      sizeClass: 'desktop',
      width: 1280,
      height: 720,
      portrait: false,
      coarse: false,
      safe: { top: 0, right: 0, bottom: 0, left: 0 },
      canAddToHome: false,
    }),
    inputMode: signal<InputMode>('keyboard'),
    touch: signal<TouchView>({ stick: null, held: [] }),
    keyLabels: signal({}),
    tutorial: signal(null),
    objective: signal(null),
    opening: signal(null),
    fieldNotes: signal<readonly FieldNote[]>([]),
    hint: signal(null),
    captions: signal<readonly Caption[]>([]),
    set(s, value) {
      if (!shallowEqual(s.peek(), value)) s.value = value;
    },
    pushFeed(text, accent, now) {
      feed.value = [...feed.peek(), { id: nextId++, text, accent, at: now }].slice(-FEED_MAX);
    },
    expireFeed(now, ttl = 4) {
      const items = feed.peek();
      if (items.length && now - (items[0]?.at ?? now) > ttl) feed.value = items.filter((i) => now - i.at <= ttl);
    },
  };
}

export interface SettingsStore {
  settings: Signal<Settings>;
  /** Applies a change and saves it. Blood can't change while the parental lock is on. */
  update(patch: Partial<Settings>): void;
  readonly locked: boolean;
  /** Locks the blood setting behind a 4-digit PIN. */
  lock(pin: string): boolean;
  /** Unlocks with the right PIN. */
  unlock(pin: string): boolean;
}

export const validPin = (pin: string): boolean => /^\d{4}$/.test(pin);

export function createSettingsStore(initial: Settings, save: (s: Settings) => void): SettingsStore {
  const settings = signal<Settings>({ ...initial });
  const commit = (next: Settings) => {
    settings.value = next;
    save(next);
  };
  return {
    settings,
    get locked() {
      return settings.peek().parentalPin !== '';
    },
    update(patch) {
      const cur = settings.peek();
      const { gore, parentalPin, ...rest } = patch;
      void parentalPin; // only lock()/unlock() change the PIN
      const next = { ...cur, ...rest };
      if (gore && !cur.parentalPin) next.gore = gore;
      commit(next);
    },
    lock(pin) {
      if (!validPin(pin)) return false;
      commit({ ...settings.peek(), parentalPin: hashPin(pin) });
      return true;
    },
    unlock(pin) {
      if (hashPin(pin) !== settings.peek().parentalPin) return false;
      commit({ ...settings.peek(), parentalPin: '' });
      return true;
    },
  };
}
