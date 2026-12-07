import * as v from 'valibot';
import type { Content } from '../../content';
import { getNoise, setSightScale } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import { warnTonight } from '../director';
import { nightBudget } from '../director/plan';
import type { Inventory } from '../inventory';
import { campaignOf } from '../campaign/hook';
import { traderOf } from '../trader/hook';
import { gridOf } from '../grid/hook';
import { tidesOf } from '../tides/hook';
import { persist, S } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { modifiersOf } from '../progression/modifiers';
import { rollLoot, type Found } from '../scavenge/loot';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { levelOf } from '../base/levelHook';
import { getClock } from '../time';
import { getZombies } from '../zombies';
import { rollMorning, weatherOn, type RadioEvent, type WeatherKind } from './roll';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): a crate of the first drop's loot comes down at (x, z) now. */
    'radio/debugDrop': { x: number; z: number };
    /** Debug only (tests, B37): today's weather turns to this kind now. */
    'radio/debugWeather': { weather: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** The radio heard this morning's messages (B25). */
    'radio/morning': { day: number; count: number };
    /** A new day's weather (B25), heard or not. */
    'radio/weather': { day: number; weather: string };
    /** A supply crate came down at (x, z): loud, and the zombies around come to look. */
    'radio/landed': { site: string; x: number; z: number };
    /** Rook opened the crate (or took more from it): what he got, and how many items are still in it. */
    'radio/opened': { got: Found[]; left: number };
  }
}

const todays = new WeakMap<Simulation, WeatherKind>();
/** Today's weather (B25), for other modules (B28: rain waters the garden); undefined without a radio module. */
export function weatherToday(sim: Simulation): WeatherKind | undefined {
  return todays.get(sim);
}

/** The supply crate of the day, from the moment the radio announces it. */
interface SupplyDrop {
  site: string;
  name: string;
  x: number;
  z: number;
  /** The clock hour it lands. */
  hour: number;
  danger: number;
  landed: boolean;
  /** Rolled when first opened. */
  opened: boolean;
  contents: Found[];
}

export interface Radio {
  /** A radio bench is standing (the radio can hear). */
  hasBench(): boolean;
  /** Today's messages (empty until a bench hears them). */
  events(): readonly RadioEvent[];
  /** Today's weather. */
  weather(): WeatherKind;
  weatherOf(id: string): WeatherKind | undefined;
  /** Today's supply drop, until it's emptied or the next morning; null otherwise. */
  drop(): SupplyDrop | null;
  /** Rook is opening the crate now; and how far along (0..1). */
  opening(): boolean;
  openProgress(): number;
  /** Rook could open the crate from (x, z). */
  canOpen(x: number, z: number): boolean;
  /** Bumps whenever any of the above changes (views rebuild). */
  version(): number;
}

/**
 * Radio events (B25, GAME_PLAN §16, mockup 19). The weather changes every morning, heard or not:
 * fog shortens zombies' sight, heat makes water drain faster. A standing radio bench hears 2–3
 * messages each morning (or as soon as one is built, that day): the weather report, then rolled by
 * weight from the world's seed and the day:
 * - **a supply drop:** a crate comes down at a site at an announced hour. Its landing is loud and
 *   draws the zombies around; Rook holds interact beside it to open it (what doesn't fit stays in).
 *   Gone at the next morning.
 * - **a horde warning:** tonight's horde is bigger and comes from the warned side (the dusk
 *   forecast shows it).
 */
const radios = new WeakMap<Simulation, Radio>();
/** The simulation's radio, if registered (the map shows it, B32). */
export function getRadio(sim: Simulation): Radio | undefined {
  return radios.get(sim);
}

export function registerRadio(sim: Simulation, content: Content, base: BaseHandle, inventory: Inventory, player: PlayerHandle): Radio {
  const rules = content.balance.radio;
  const clock = getClock(sim);
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const mods = modifiersOf(sim);
  const rng = sim.rng.fork('radio');
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const points = content.bases.get(base.id).spawnPoints.map((p) => p.id);
  const kinds = new Map(rules.weather.kinds.map((k) => [k.id, k]));

  let day = 0,
    heard = false,
    events: RadioEvent[] = [],
    drop: SupplyDrop | null = null,
    foreignDrop: Found[] = [],
    weather = rules.weather.kinds[0]!,
    opening = false,
    held = 0,
    version = 0;
  const bump = () => version++;

  /** What the campaign's masts open (B39): more channels, the rescue frequency once it's called; and where the trader is (B41). */
  const channels = () => {
    const c = campaignOf(sim);
    const trader = traderOf(sim)?.announce(day) ?? null;
    const outage = gridOf(sim)?.outage(day) ?? null; // B46
    const tide = tidesOf(sim)?.forecast(day) ?? null; // B47
    const mast = levelOf(sim)?.channels() ?? 0; // B51: the safehouse's roof mast
    const open = (c?.channels() ?? 0) + mast;
    return { ...(c ? { rescue: c.rescueAfter() } : {}), ...(open ? { channels: open } : {}), trader, outage, tide };
  };
  const applyWeather = (d: number) => setWeather(weatherOn(rules, sim.seed, d));
  const setWeather = (k: WeatherKind) => {
    weather = k;
    todays.set(sim, weather);
    setSightScale(sim, weather.sight);
    noise.scale = weather.noise; // B44: rain and storms cover noise
    mods.set('weather', weather.water === 1 ? [] : [{ stat: 'water.drain', op: 'mul', value: weather.water }]);
  };

  /** Today's messages: the drop is scheduled, a horde warning goes to the director. */
  const hear = (ctx: SimContext | null) => {
    heard = true;
    events = rollMorning(rules, { seed: sim.seed, day, bigNight: nightBudget(content, day).big, points, ...channels() });
    const d = events.find((x) => x.kind === 'drop');
    const site = d?.kind === 'drop' ? rules.drop.sites.find((s) => s.id === d.site) : undefined;
    drop =
      d?.kind === 'drop' && site
        ? {
            site: site.id,
            name: site.name,
            x: site.x,
            z: site.z,
            hour: d.hour,
            danger: d.danger,
            landed: false,
            opened: false,
            contents: [],
          }
        : null;
    const h = events.find((x) => x.kind === 'horde');
    warnTonight(sim, h?.kind === 'horde' ? { point: h.point, budget: rules.horde.budget } : null);
    bump();
    (ctx?.events ?? sim.events).emit('radio/morning', { day, count: events.length });
  };

  /** A new morning: the weather turns, yesterday's messages and crate are gone, and a bench hears today's. */
  const morning = (d: number) => {
    day = d;
    heard = false;
    events = [];
    [drop, foreignDrop] = [null, []];
    warnTonight(sim, null);
    applyWeather(d);
    bump();
    sim.events.emit('radio/weather', { day: d, weather: weather.id });
    if (base.standingOf(rules.bench) > 0) hear(null);
  };

  const land = (ctx: SimContext, now: number) => {
    if (!drop) return;
    drop.landed = true;
    noise.emit(drop.x, drop.z, rules.drop.noise, now);
    const zombies = getZombies(sim, content);
    const n = rng.int(rules.drop.zombies[0], rules.drop.zombies[1]);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, Math.PI * 2),
        r = rng.range(rules.drop.ring[0], rules.drop.ring[1]);
      zombies.spawn('walker', drop.x + Math.cos(a) * r, drop.z + Math.sin(a) * r, 6);
    }
    bump();
    ctx.events.emit('radio/landed', { site: drop.site, x: drop.x, z: drop.z });
  };

  const debugDrop = (x: number, z: number) => {
    const t = rules.table.find((r) => r.kind === 'drop');
    if (!t) return;
    const hour = clock?.hour() ?? 0;
    events = [
      ...events.filter((x) => x.kind !== 'drop'),
      { kind: 'drop', id: t.id, danger: t.danger, site: 'here', hour, loot: t.loot ?? '' },
    ];
    foreignDrop = [];
    drop = { site: 'here', name: 'here', x, z, hour, danger: t.danger, landed: false, opened: false, contents: [] };
    heard = true;
    bump();
  };

  const canOpen = (x: number, z: number) => !!drop?.landed && Math.hypot(x - drop.x, z - drop.z) <= rules.drop.reach;
  base.claim(canOpen);

  /** Seconds to hold: the full hold to open it, a short one to take what's left. */
  const holdTime = (d: SupplyDrop) => (d.opened ? Math.min(0.4, rules.drop.hold) : rules.drop.hold);

  /** Whether Rook is holding interact, free to work, beside the landed crate. */
  const working = (): boolean => {
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint;
    if (combat.isDead(e) || busy || !player.Player.interact[e]) return false;
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    return base.repairable(x, z) < 0 && canOpen(x, z);
  };

  /** The crate opens (rolled once) and gives what fits; emptied, it's gone. */
  const takeFrom = (ctx: SimContext, d: SupplyDrop) => {
    if (!d.opened) {
      const loot = events.find((x) => x.kind === 'drop');
      d.contents = loot?.kind === 'drop' && content.loot.has(loot.loot) ? rollLoot(content.loot.get(loot.loot), rng) : [];
      d.opened = true;
    }
    const got: Found[] = [],
      left: Found[] = [];
    for (const f of d.contents) {
      const rest = inventory.give(f.item, f.count);
      if (rest < f.count) got.push({ item: f.item, count: f.count - rest });
      if (rest > 0) left.push({ item: f.item, count: rest });
    }
    inventory.bump();
    d.contents = left;
    const count = left.reduce((n, f) => n + f.count, 0);
    ctx.events.emit('radio/opened', { got, left: count });
    if (count === 0) [drop, foreignDrop] = [null, []];
  };

  /** Holding interact beside the landed crate. */
  const open = (ctx: SimContext) => {
    const d = drop;
    if (!d || !working()) {
      if (opening) bump();
      opening = false;
      held = 0;
      return;
    }
    opening = true;
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(d.x - (T.x[e] ?? 0), d.z - (T.z[e] ?? 0));
    held += ctx.dt;
    if (held < holdTime(d)) return;
    held = 0;
    opening = false;
    takeFrom(ctx, d);
    bump();
  };

  sim.addSystem(
    'radio',
    (ctx) => {
      if (!clock) return;
      const d = clock.day(),
        phase = clock.phase();
      if (d !== day && (phase === 'day' || day === 0)) morning(d);
      for (const c of ctx.commands) {
        if (c.type === 'radio/debugDrop') debugDrop(c.payload.x, c.payload.z);
        if (c.type === 'radio/debugWeather' && kinds.has(c.payload.weather)) setWeather(kinds.get(c.payload.weather)!);
      }
      // A bench built later in the day hears that day's messages (only by day: dusk's forecast is set).
      if (!heard && phase === 'day' && base.standingOf(rules.bench) > 0) hear(ctx);
      if (drop && !drop.landed && (phase === 'day' || drop.site === 'here') && clock.hour() >= drop.hour) land(ctx, sim.tick * ctx.dt);
      open(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  // Saves (B25): the day, whether it was heard, and the crate. The messages and the weather follow
  // from the world's seed and the day; a horde warning is given to the director again.
  const Found = v.object({ item: v.string(), count: S.int });
  persist(sim, {
    key: 'radio',
    schema: v.object({
      day: S.int,
      heard: v.boolean(),
      drop: v.nullable(
        v.object({
          site: v.string(),
          name: v.string(),
          x: S.num,
          z: S.num,
          hour: S.num,
          danger: S.int,
          landed: v.boolean(),
          opened: v.boolean(),
          contents: v.array(Found),
        }),
      ),
    }),
    save: () => ({
      day,
      heard,
      drop: drop ? { ...drop, contents: [...drop.contents, ...foreignDrop].map((c) => ({ ...c })) } : null,
    }),
    load: (d) => {
      day = d.day;
      heard = d.heard;
      // Messages are re-rolled from the world and the day (the same ones); the crate's state is what was saved.
      events = heard ? rollMorning(rules, { seed: sim.seed, day, bigNight: nightBudget(content, day).big, points, ...channels() }) : [];
      drop = d.drop ? { ...d.drop, contents: d.drop.contents.filter((c) => content.items.has(c.item)).map((c) => ({ ...c })) } : null;
      // Items from a newer build (B62) stay in the crate's save, never in its loot.
      foreignDrop = d.drop?.contents.filter((c) => !content.items.has(c.item)) ?? [];
      const h = events.find((x) => x.kind === 'horde');
      warnTonight(sim, h?.kind === 'horde' ? { point: h.point, budget: rules.horde.budget } : null);
      if (day > 0) applyWeather(day);
      bump();
    },
  });

  const handle: Radio = {
    hasBench: () => base.standingOf(rules.bench) > 0,
    events: () => events,
    weather: () => weather,
    weatherOf: (id) => kinds.get(id),
    drop: () => drop,
    opening: () => opening,
    openProgress: () => (opening && drop ? Math.min(1, held / holdTime(drop)) : 0),
    canOpen,
    version: () => version,
  };
  radios.set(sim, handle);
  return handle;
}
