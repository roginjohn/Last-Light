import { Rng } from '../../core/rng';
import type { Content } from '../../content';

type Rules = NonNullable<Content['balance']['journal']>['challenges'];
export type Challenge = Rules['pool'][number];

const pad = (n: number) => String(n).padStart(2, '0');

/** A local calendar day as "YYYY-MM-DD" (the daily challenges' key). */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The Monday that starts `d`'s week, as "YYYY-MM-DD" (the weekly challenges' key). */
export function weekKey(d: Date): string {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(monday);
}

/**
 * The challenges of one kind for one day or week (B53, GAME_PLAN §16): seeded from the kind and the
 * date key alone, so every player (and every reload, offline) gets the same ones. Picks differ in what
 * they count where the pool allows; the order follows the pool.
 */
export function pickChallenges(rules: Rules, kind: Challenge['kind'], key: string): Challenge[] {
  const pool = rules.pool.filter((c) => c.kind === kind);
  const rng = new Rng(`challenges:${kind}:${key}`);
  const order = pool.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const want = Math.min(rules[kind], pool.length);
  const picked: number[] = [];
  const tracks = new Set<string>();
  for (const i of order)
    if (picked.length < want && !tracks.has(pool[i]!.track)) {
      picked.push(i);
      tracks.add(pool[i]!.track);
    }
  for (const i of order) if (picked.length < want && !picked.includes(i)) picked.push(i);
  return picked.sort((a, b) => a - b).map((i) => pool[i]!);
}
