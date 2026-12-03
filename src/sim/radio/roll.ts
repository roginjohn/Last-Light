import type { Content } from '../../content';
import { Rng } from '../../core/rng';

type Rules = Content['balance']['radio'];
export type WeatherKind = Rules['weather']['kinds'][number];

/** One message the radio heard this morning. */
export type RadioEvent =
  | { kind: 'weather'; id: 'weather'; danger: 0; forecast: string[] }
  | { kind: 'drop'; id: string; danger: number; site: string; hour: number; loot: string }
  | { kind: 'horde'; id: string; danger: number; point: string }
  /** A distress call (B40): someone waits at a site until dusk, to be found and brought home. */
  | { kind: 'distress'; id: string; danger: number; site: string }
  /** The rescue frequency (B39): the helicopter comes the dawn after night `final`. */
  | { kind: 'rescue'; id: 'rescue'; danger: 0; final: number }
  /** The trader (B41): Mack's cart is at `site` (a name) today, or gets there tomorrow. */
  | { kind: 'trader'; id: 'trader'; danger: 0; site: string; today: boolean }
  /** An outage (B46): a storm brought a line down, or Brutes wrecked a substation. */
  | { kind: 'outage'; id: 'outage'; danger: 1; cause: 'storm' | 'brute'; name: string }
  /** A horde tide's forecast (B47): how many, which side of home, how far, and days out if it's coming. */
  | { kind: 'tide'; id: 'tide'; danger: 2; size: number; dir: string; dist: number; days: number | null };

function weighted<T extends { weight: number }>(rng: Rng, list: readonly T[]): T | undefined {
  const total = list.reduce((n, x) => n + x.weight, 0);
  let r = rng.next() * total;
  for (const x of list) if ((r -= x.weight) < 0) return x;
  return list.at(-1);
}

/** The weather on a day: day 1 is always calm (the first kind); later days are rolled from the world's seed. */
export function weatherOn(rules: Rules, seed: number | string, day: number): WeatherKind {
  const kinds = rules.weather.kinds;
  if (day <= 1) return kinds[0]!;
  return weighted(new Rng(`${seed}|weather|${day}`), kinds) ?? kinds[0]!;
}

/** What it takes to roll a morning: the world, the day, and whether tonight is a Big Night (no horde warning then). */
export interface RollInputs {
  seed: number | string;
  day: number;
  bigNight: boolean;
  /** The base's spawn points (where a warned horde comes from). */
  points: readonly string[];
  /** Channels the repaired relay masts opened (B39): each adds a message a morning. */
  channels?: number;
  /** The rescue's Final Night, once it's called (B39): the rescue frequency is heard too. */
  rescue?: number | null;
  /** Where the trader is today or will be tomorrow (B41), if anywhere: always heard, like the rescue. */
  trader?: { site: string; today: boolean } | null;
  /** This morning's grid outage (B46), if any: always heard, like the trader. */
  outage?: { cause: 'storm' | 'brute'; name: string } | null;
  /** The horde tide nearest home (B47), if any: always heard. */
  tide?: { size: number; dir: string; dist: number; days: number | null } | null;
}

/**
 * The morning's messages (B25, GAME_PLAN §16). Pure: the same world and day always hear the same
 * messages. The weather report always comes first; then `messages.min`–`messages.max` in all,
 * rolled by weight from the events open today, at most one of each kind.
 */
export function rollMorning(rules: Rules, input: RollInputs): RadioEvent[] {
  const rng = new Rng(`${input.seed}|radio|${input.day}`);
  const forecast = Array.from({ length: rules.weather.forecast }, (_, i) => weatherOn(rules, input.seed, input.day + i).id);
  const out: RadioEvent[] = [{ kind: 'weather', id: 'weather', danger: 0, forecast }];
  const want = rng.int(rules.messages.min, rules.messages.max) + (input.channels ?? 0);
  if (input.rescue) out.push({ kind: 'rescue', id: 'rescue', danger: 0, final: input.rescue });
  if (input.trader) out.push({ kind: 'trader', id: 'trader', danger: 0, ...input.trader });
  if (input.outage) out.push({ kind: 'outage', id: 'outage', danger: 1, ...input.outage });
  if (input.tide) out.push({ kind: 'tide', id: 'tide', danger: 2, ...input.tide });
  const extra = out.length - 1;
  let open = rules.table.filter((t) => t.from <= input.day && !(t.kind === 'horde' && (input.bigNight || input.points.length === 0)));
  while (out.length < want + extra && open.length > 0) {
    const t = weighted(rng, open);
    if (!t) break;
    open = open.filter((x) => x.kind !== t.kind);
    if (t.kind === 'drop') {
      const site = rng.pick(rules.drop.sites);
      out.push({
        kind: 'drop',
        id: t.id,
        danger: t.danger,
        site: site.id,
        hour: rng.int(rules.drop.hours[0], rules.drop.hours[1]),
        loot: t.loot ?? '',
      });
    } else if (t.kind === 'distress') {
      out.push({ kind: 'distress', id: t.id, danger: t.danger, site: rng.pick(rules.drop.sites).id });
    } else {
      out.push({ kind: 'horde', id: t.id, danger: t.danger, point: rng.pick(input.points) });
    }
  }
  return out;
}
