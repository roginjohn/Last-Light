import type { Content } from '../../content';

/** One wave as planned: when it gives up, and who comes from where. */
export interface PlannedWave {
  timeout: number;
  spawns: { zombie: string; count: number; point: string }[];
}

/** A night as the director planned it: what the forecast shows and exactly what spawns. */
export interface NightPlan {
  night: number;
  /** Every `period`-th night: a bigger horde led by the boss. */
  big: boolean;
  /** Threat points spent (night 1: what its hand-made waves cost). */
  budget: number;
  /** Zombie health multiplier for the night. */
  health: number;
  waves: PlannedWave[];
  /** The campaign's Final Night (B39). */
  final?: boolean | undefined;
}

/** What the director reads from the world when it plans (at dusk). */
export interface PlanInputs {
  night: number;
  /** The base's defense rating (B17). */
  rating: number;
  /** Seconds Rook was louder than `noise.loud` metres since dawn. */
  loudSeconds: number;
  /** Where the weakest wall is (the horde leans on it), or null. */
  weakest: { x: number; z: number } | null;
  /** Where the gate is (Brutes and the boss come from the nearest point), or null. */
  gate: { x: number; z: number } | null;
  /** A horde warning heard on the radio this morning (B25): the bulk comes from `point`, and the budget × `budget`. */
  warning?: { point: string; budget: number } | null;
}

/** Threat points for a night before modifiers: the trend (×`growth` a night, capped) on a sawtooth, ×`bigNight` on Big Nights. */
export function nightBudget(content: Content, night: number): { budget: number; big: boolean } {
  const d = content.balance.director;
  const trend = Math.min(d.budget.cap, d.budget.first * d.budget.growth ** (night - 1));
  const pos = (night - 1) % d.period;
  const big = pos === d.period - 1;
  const saw = d.floor + (1 - d.floor) * (pos / (d.period - 1));
  return { budget: trend * saw * (big ? d.bigNight : 1), big };
}

/** Splits `n` over `weights` (largest remainder: ties go to later, bigger waves). */
function split(n: number, weights: readonly number[]): number[] {
  const raw = weights.map((w) => n * w);
  const out = raw.map(Math.floor);
  let left = n - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || b.i - a.i);
  for (const { i } of order) if (left-- > 0) out[i]! += 1;
  return out;
}

/**
 * Plans a night (B19, GAME_PLAN §7). Pure and deterministic: the same inputs give the same night,
 * so the dusk forecast is exactly what spawns.
 * - Night 1 is the hand-made night from `nights/`.
 * - Later nights: the budget (sawtooth, plus a pull from the defense rating and the day's noise) buys
 *   zombies from the roster by share and cost (walkers take what's left); a Big Night adds the boss.
 * - Waves grow through the night (weights 1, 2, 3…); a wave over `maxPerWave` sheds walkers first.
 * - Walkers mass at the spawn point nearest the weakest wall (`focus`), the rest spread out;
 *   runners come from the other points (flanking); Brutes and the boss from the point nearest the gate.
 * - Over time (B45): from `armor.from` a share of the walkers wear scrap armor, from `packs.from`
 *   Screamers come in whole packs, and from `escorts.from` the boss brings escorts.
 */
export function planNight(content: Content, nightId: string, input: PlanInputs): NightPlan {
  const def = content.nights.get(nightId);
  const d = content.balance.director;
  const cost = (id: string) => d.roster.find((r) => r.zombie === id)?.cost ?? 1;
  if (input.night <= 1) {
    const budget = def.waves.reduce((n, w) => n + w.spawns.reduce((m, s) => m + s.count * cost(s.zombie), 0), 0);
    return {
      night: 1,
      big: false,
      budget,
      health: 1,
      waves: def.waves.map((w) => ({ timeout: w.timeout, spawns: w.spawns.map((s) => ({ ...s })) })),
    };
  }
  const n = input.night;
  const { budget: base, big } = nightBudget(content, n);
  const pull =
    1 + Math.min(d.rating.max, (input.rating / 100) * d.rating.per100) + Math.min(d.noise.max, input.loudSeconds * d.noise.perSecond);
  const budget = base * pull * (input.warning?.budget ?? 1);

  // Buy the specials by share (rounded), then walkers (the first roster entry) with what's left.
  const roster = d.roster.filter((r) => r.from <= n);
  const shares = roster.reduce((a, r) => a + r.share, 0) || 1;
  const filler = roster[0]!;
  const counts = new Map<string, number>();
  let spent = 0;
  for (const r of roster.slice(1)) {
    const k = Math.round((budget * r.share) / shares / r.cost);
    counts.set(r.zombie, k);
    spent += k * r.cost;
  }
  counts.set(filler.zombie, Math.max(0, Math.floor((budget - spent) / filler.cost)));
  // Zombies that change over time (B45): walkers in scrap armor, Screamers in whole packs.
  const armor = d.armor && n >= d.armor.from ? d.armor : null;
  if (armor) {
    const k = Math.round((counts.get(filler.zombie) ?? 0) * armor.share);
    counts.set(filler.zombie, (counts.get(filler.zombie) ?? 0) - k);
    counts.set(armor.zombie, k);
  }
  const unit = (id: string) => (d.packs && n >= d.packs.from && id === d.packs.zombie ? d.packs.size : 1);
  for (const [zombie, k] of counts) counts.set(zombie, Math.ceil(k / unit(zombie)) * unit(zombie));

  const waves = big || n >= d.waves.lateFrom ? d.waves.late : d.waves.normal;
  const sum = (waves * (waves + 1)) / 2;
  const weights = Array.from({ length: waves }, (_, i) => (i + 1) / sum);
  const perWave = Array.from({ length: waves }, () => new Map<string, number>());
  for (const [zombie, k] of counts) split(k / unit(zombie), weights).forEach((c, i) => perWave[i]!.set(zombie, c * unit(zombie)));
  if (big) perWave[waves - 1]!.set(d.boss, 1);
  // From night 25 the boss brings escorts (B45): room is kept for them in the last wave.
  const escorts = big && d.escorts && n >= d.escorts.from ? d.escorts.spawns : [];
  const room = escorts.reduce((a, e) => a + e.count, 0);
  const order = [filler.zombie, ...(armor ? [armor.zombie] : []), ...roster.slice(1).map((r) => r.zombie)];
  perWave.forEach((w, i) => trim(w, d.maxPerWave - (i === waves - 1 ? room : 0), order, unit));
  const last = perWave[waves - 1]!;
  for (const e of escorts) last.set(e.zombie, (last.get(e.zombie) ?? 0) + e.count);

  const spots = pointsFor(content, def.base, input);
  const night = content.balance.time.night;
  const timeout = Math.max(30, (night - d.margin - d.gap * (waves - 1)) / waves);
  return {
    night: n,
    big,
    budget: Math.round(budget * 10) / 10,
    health: Math.min(d.health.cap, d.health.growth ** (n - 1)),
    waves: perWave.map((w) => ({ timeout, spawns: place(content, w, d.focus, spots, unit) })),
  };
}

/** Drops zombies from a wave until it fits `max`: walkers first, then the others in roster order (packs whole). */
function trim(wave: Map<string, number>, max: number, order: readonly string[], unit: (id: string) => number): void {
  let over = [...wave.values()].reduce((a, b) => a + b, 0) - max;
  for (const id of order) {
    if (over <= 0) return;
    const k = wave.get(id) ?? 0;
    const cut = Math.min(k, Math.ceil(over / unit(id)) * unit(id));
    wave.set(id, k - cut);
    over -= cut;
  }
}

interface Spots {
  /** Nearest the weakest wall. */
  focus: string;
  /** Nearest the gate. */
  gate: string;
  /** Every other point (flanks), stable order. */
  others: string[];
}

/**
 * The spawn points the horde uses: the one in the direction of the weakest wall (from home), the
 * one toward the gate, and the rest. By direction, not distance: a point slightly nearer but on
 * another side of the base would send them the long way round.
 */
function pointsFor(content: Content, baseId: string, input: PlanInputs): Spots {
  const base = content.bases.get(baseId);
  const h = base.home;
  const toward = (to: { x: number; z: number }) => {
    const tx = to.x - h.x,
      tz = to.z - h.z;
    const cos = (p: { x: number; z: number }) =>
      ((p.x - h.x) * tx + (p.z - h.z) * tz) / (Math.hypot(p.x - h.x, p.z - h.z) * Math.hypot(tx, tz) || 1);
    return [...base.spawnPoints].sort((a, b) => cos(b) - cos(a) || (a.id < b.id ? -1 : 1))[0]!.id;
  };
  const warned = input.warning && base.spawnPoints.some((p) => p.id === input.warning?.point) ? input.warning.point : null;
  const focus = warned ?? (input.weakest ? toward(input.weakest) : base.spawnPoints[0]!.id);
  const gate = input.gate ? toward(input.gate) : focus;
  const others = base.spawnPoints.map((p) => p.id).filter((id) => id !== focus);
  return { focus, gate, others: others.length ? others : [focus] };
}

/**
 * Where a wave's zombies come from, by behavior (merged per zombie and point): walkers and Bloaters
 * mass at the weakest wall; runners, Crawlers and Screamers (a pack from one point) spread round the
 * flanks; Brutes and the boss come by the gate.
 */
function place(
  content: Content,
  wave: Map<string, number>,
  focus: number,
  spots: Spots,
  unit: (id: string) => number,
): PlannedWave['spawns'] {
  const out = new Map<string, { zombie: string; count: number; point: string }>();
  const add = (zombie: string, point: string, count: number) => {
    if (count <= 0) return;
    const key = `${zombie}@${point}`;
    const e = out.get(key);
    if (e) e.count += count;
    else out.set(key, { zombie, count, point });
  };
  const spread = (zombie: string, count: number) =>
    split(
      count / unit(zombie),
      spots.others.map(() => 1 / spots.others.length),
    ).forEach((c, i) => add(zombie, spots.others[i]!, c * unit(zombie)));
  for (const [zombie, count] of wave) {
    const behavior = content.zombies.get(zombie).behavior;
    if (behavior === 'walker' || behavior === 'bloater') {
      const massed = Math.round(count * focus);
      add(zombie, spots.focus, massed);
      spread(zombie, count - massed);
    } else if (behavior === 'runner' || behavior === 'crawler' || behavior === 'screamer') spread(zombie, count);
    else add(zombie, spots.gate, count);
  }
  return [...out.values()];
}

/**
 * A planned night as the run plays it (B39): every wave's counts × the run's horde size (never a
 * group to nothing), and on the Final Night × its scale, tougher, a Big Night led by the boss.
 */
export function adjustPlan(
  plan: NightPlan,
  horde: number,
  final: { scale: number; health: number; boss: string; spawn: string } | null,
): NightPlan {
  const k = horde * (final ? final.scale : 1);
  const waves = plan.waves.map((w) => ({ ...w, spawns: w.spawns.map((s) => ({ ...s, count: Math.max(1, Math.round(s.count * k)) })) }));
  if (final && !waves.some((w) => w.spawns.some((s) => s.zombie === final.boss))) {
    const last = waves.at(-1);
    last?.spawns.push({ zombie: final.boss, count: 1, point: last.spawns[0]?.point ?? final.spawn });
  }
  return final ? { ...plan, waves, big: true, final: true, health: plan.health * final.health } : { ...plan, waves };
}
