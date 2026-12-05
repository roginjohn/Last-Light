import type { Content } from '../../content';
import type { RunSettings } from '../run';
import { simulateCampaign, TYPICAL, type CampaignResult, type Profile } from './campaign';

/** What a batch of seeded campaigns came to (B57, ADR 0062). Shares are 0..1. */
export interface Report {
  runs: number;
  /** Rescued without going down once. */
  cleanWin: number;
  /** Rescued at all (downs allowed; with permadeath a down ends the run). */
  rescued: number;
  /** Median night of the rescue (rescued runs). */
  medianNight: number;
  /** Nights 1–6 that held (no wall fell). */
  earlyHeld: number;
  /** Nights 7–13 that held. */
  midHeld: number;
  /** Big Nights (and the Final Night) where a wall fell. */
  bigBreached: number;
  /** Final Nights where Rook went down. */
  finalDown: number;
  /** Downs per campaign. */
  downs: number;
}

const share = (n: number, d: number) => (d ? n / d : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** Sums a batch of campaigns into a report. */
export function summarize(results: readonly CampaignResult[]): Report {
  const nights = results.flatMap((r) => r.log);
  const early = nights.filter((n) => n.night <= 6);
  const mid = nights.filter((n) => n.night >= 7 && n.night <= 13);
  const big = nights.filter((n) => n.big || n.final);
  const finals = nights.filter((n) => n.final);
  const rescued = results.filter((r) => r.outcome === 'rescued');
  return {
    runs: results.length,
    cleanWin: share(rescued.filter((r) => r.downs === 0).length, results.length),
    rescued: share(rescued.length, results.length),
    medianNight: median(rescued.map((r) => r.nights)),
    earlyHeld: share(early.filter((n) => n.held).length, early.length),
    midHeld: share(mid.filter((n) => n.held).length, mid.length),
    bigBreached: share(big.filter((n) => !n.held).length, big.length),
    finalDown: share(finals.filter((n) => n.down).length, finals.length),
    downs: share(
      results.reduce((a, r) => a + r.downs, 0),
      results.length,
    ),
  };
}

/** Runs `runs` campaigns from seed `from` on: the harness the balance report and its test use. */
export function runHarness(content: Content, nightId: string, run: RunSettings, runs = 100, profile: Profile = TYPICAL, from = 1): Report {
  const out: CampaignResult[] = [];
  for (let s = from; s < from + runs; s++) out.push(simulateCampaign(content, nightId, run, s, profile));
  return summarize(out);
}

/** A target: [min, max] for a report field. */
export type Bands = Partial<Record<keyof Report, readonly [number, number]>>;

/** The report's fields outside their bands, as "field 0.42 not in [0.5, 0.8]". */
export function outOfBands(r: Report, bands: Bands): string[] {
  return Object.entries(bands).flatMap(([k, b]) => {
    const v = r[k as keyof Report];
    return b && (v < b[0] || v > b[1]) ? [`${k} ${v.toFixed(2)} not in [${b[0]}, ${b[1]}]`] : [];
  });
}
