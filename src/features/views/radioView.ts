import type { Radio } from '../../sim/radio';
import type { RadioEvent } from '../../sim/radio/roll';
import type { Clock } from '../../sim/time';
import { formatHour } from '../../ui/hud/clockText';
import type { RadioCard, RadioView } from '../../ui/radio/types';
import { EN } from '../../ui/strings/en';
import { EN_RADIO } from '../../ui/strings/enRadio';

const R = EN_RADIO;

/** "4 h 30 m" of clock time. */
const span = (hours: number) => {
  const m = Math.max(0, Math.round(hours * 60));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} m` : `${m} m`;
};
/** Compass side of (x, z) seen from home (+x east, +z south). */
export const sideOf = (home: { x: number; z: number }, x: number, z: number): string => {
  const dx = x - home.x,
    dz = z - home.z;
  return Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 'east' : 'west') : dz >= 0 ? 'south' : 'north';
};

export interface RadioViewInput {
  radio: Radio;
  clock: Clock;
  home: { x: number; z: number };
  /** Where each of the base's spawn points is (a horde warning names its side). */
  points: ReadonlyMap<string, { x: number; z: number }>;
  /** The radio's named sites (B40: where a distress call comes from). */
  sites?: readonly { id: string; name: string }[];
  /** What weather does beyond the radio (B44): the wet warmth drain, the rain tank, lightning; and in-game hour length. */
  effects?: { wet: number; tankEvery: number; hourSeconds: number } | null | undefined;
}

/**
 * The Radio tab (B25, mockup 19), built from the sim. A chunk of its own, loaded just after startup.
 */
export function radioView({ radio, clock, home, points, effects }: RadioViewInput): RadioView {
  const day = clock.day(),
    hour = clock.hour();
  const heading = R.heading(day, formatHour(hour));
  const frequency = (88 + ((day * 37) % 200) / 10).toFixed(1);
  if (!radio.hasBench() && radio.events().length === 0) return { heading, frequency, signal: 0, cards: [], empty: R.noBench };
  if (radio.events().length === 0) return { heading, frequency, signal: 2, cards: [], empty: R.quiet };
  const cards = radio.events().map((e) => cardOf(e, { radio, clock, home, points, effects }, day, hour));
  return { heading, frequency, signal: 3, cards, empty: null };
}

type Kind = ReturnType<Radio['weather']>;
type Effect = NonNullable<RadioCard['effects']>[number];
const pct = (k: number) => `${k > 1 ? '+' : '−'}${Math.round(Math.abs(k - 1) * 100)}%`;

/** What today's weather does to play (B44, mockup 20): only the effects that apply. */
export function weatherEffects(w: Kind, fx: RadioViewInput['effects']): Effect[] {
  const E = R.weather.effect;
  const out: Effect[] = [];
  if (w.noise !== 1) out.push({ id: 'noise', label: E.noise, value: pct(w.noise), good: w.noise < 1 });
  if (w.sight !== 1) out.push({ id: 'sight', label: E.sight, value: pct(w.sight), good: w.sight < 1 });
  if (w.water !== 1) out.push({ id: 'water', label: E.water, value: pct(w.water), good: w.water < 1 });
  if (fx && w.wet) {
    const hours = Math.max(0.5, Math.round((fx.tankEvery / fx.hourSeconds) * 2) / 2);
    out.push({ id: 'tank', label: E.tank, value: E.tankRate(hours), good: true });
    out.push({ id: 'fire', label: E.fire, value: E.blocked, good: true });
    out.push({ id: 'wet', label: E.wet, value: `×${fx.wet}`, good: false });
  }
  if (fx && w.water > 1) {
    out.push({ id: 'spark', label: E.spark, value: E.risk, good: false });
    out.push({ id: 'hot', label: E.hot, value: E.risk, good: false });
  }
  if (fx && w.storm) out.push({ id: 'lightning', label: E.lightning, value: E.strikes, good: false });
  return out;
}

function weatherCard(radio: Radio, forecast: readonly string[], day: number, fx: RadioViewInput['effects']): RadioCard {
  const w = radio.weather();
  return {
    kind: 'weather',
    title: R.weather.title,
    body: R.weather.body(w.name, EN.radio.effects[w.id] ?? ''),
    whenLabel: R.weather.whenLabel,
    when: w.name,
    danger: 0,
    forecast: forecast.map((id, i) => ({ day: R.weather.days[i] ?? R.weather.day(day + i), id, name: radio.weatherOf(id)?.name ?? id })),
    effects: weatherEffects(w, fx),
    note: R.weather.note[w.id] ?? '',
  };
}

function dropCard(
  radio: Radio,
  home: { x: number; z: number },
  e: { site: string; hour: number; danger: number },
  hour: number,
): RadioCard {
  const d = radio.drop();
  const dir = d ? R.away(Math.round(Math.hypot(d.x - home.x, d.z - home.z)), sideOf(home, d.x, d.z)) : '';
  const down = !d || d.landed;
  const body = !d ? R.drop.emptied : !d.landed ? R.drop.body(formatHour(e.hour), dir) : d.opened ? R.drop.opened(dir) : R.drop.landed(dir);
  return {
    kind: 'drop',
    title: R.drop.title(d?.name ?? e.site),
    body,
    whenLabel: down ? R.drop.down : R.drop.in,
    when: down ? R.drop.now : span(e.hour - hour),
    danger: e.danger,
  };
}

/** The trader's card (B41): where Mack's cart is today, or will be tomorrow. */
const traderCard = (site: string, today: boolean): RadioCard => ({
  kind: 'trader',
  title: R.trader.title(site),
  body: today ? R.trader.today(site) : R.trader.tomorrow(site),
  whenLabel: R.trader.whenLabel,
  when: today ? R.trader.now : R.trader.next,
  danger: 0,
});

function cardOf(e: RadioEvent, input: RadioViewInput, day: number, hour: number): RadioCard {
  if (e.kind === 'weather') return weatherCard(input.radio, e.forecast, day, input.effects);
  if (e.kind === 'drop') return dropCard(input.radio, input.home, e, hour);
  if (e.kind === 'distress') {
    const site = input.sites?.find((s) => s.id === e.site);
    return {
      kind: 'distress',
      title: R.distress.title,
      body: R.distress.body(site?.name ?? e.site),
      whenLabel: R.distress.whenLabel,
      when: R.distress.when,
      danger: e.danger,
    };
  }
  if (e.kind === 'trader') return traderCard(e.site, e.today);
  if (e.kind === 'rescue')
    return {
      kind: 'rescue',
      title: R.rescue.title,
      body: R.rescue.body(e.final),
      whenLabel: R.rescue.whenLabel,
      when: R.rescue.when(e.final),
      danger: 0,
    };
  if (e.kind === 'outage')
    return {
      kind: 'outage',
      title: R.outage.title,
      body: R.outage.body[e.cause](e.name),
      whenLabel: R.outage.whenLabel,
      when: R.outage.when,
      danger: e.danger,
    };
  if (e.kind === 'tide')
    return {
      kind: 'tide',
      title: R.tide.title(e.size),
      body: e.days === null ? R.tide.elsewhere(e.dir, e.dist) : R.tide.coming(e.dir, e.dist, e.days),
      whenLabel: R.tide.whenLabel,
      when: R.tide.when(e.days),
      danger: e.days === null ? 1 : e.danger + (e.days <= 1 ? 1 : 0),
    };
  const p = input.points.get(e.point);
  return {
    kind: 'horde',
    title: R.horde.title,
    body: R.horde.body(p ? sideOf(input.home, p.x, p.z) : 'dark'),
    whenLabel: R.horde.whenLabel,
    when: R.horde.heavy,
    danger: e.danger,
  };
}
