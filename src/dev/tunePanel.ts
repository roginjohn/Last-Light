import type { Content } from '../content';
import { DIFFICULTIES, DIFFICULTY, type Difficulty } from '../core/difficulty';
import { getBase } from '../sim/base';
import { getNight } from '../sim/director';
import { CAMPAIGN } from '../sim/run';
import type { Simulation } from '../sim/simulation';
import { getClock } from '../sim/time';
import { BANDS } from '../sim/tuning/bands';
import { outOfBands, runHarness, type Report } from '../sim/tuning/harness';
import { canHold, wallsOf, type HoldVerdict } from '../sim/tuning/tonight';

/** The knobs the panel turns: director and campaign numbers, live in the harness (never in the running game). */
const KNOBS = [
  ['growth', 'Director growth / night', 1, 1.2, 0.01],
  ['bigNight', 'Big Night ×', 1, 2, 0.05],
  ['final', 'Final Night ×', 1, 2, 0.05],
  ['horde', 'Horde ×', 0.5, 2, 0.05],
  ['loot', 'Loot ×', 0.5, 1.5, 0.05],
] as const;
type Knob = (typeof KNOBS)[number][0];

/** The content with the panel's director and campaign numbers in place. */
export function tuned(content: Content, k: Readonly<Record<Knob, number>>): Content {
  const b = content.balance;
  return {
    ...content,
    balance: {
      ...b,
      director: { ...b.director, bigNight: k.bigNight, budget: { ...b.director.budget, growth: k.growth } },
      ...(b.campaign ? { campaign: { ...b.campaign, final: { ...b.campaign.final, scale: k.final } } } : {}),
    },
  };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** A report as lines, each field marked when it's out of the preset's bands. */
export function reportLines(r: Report, d: Difficulty): string[] {
  const out = outOfBands(r, BANDS[d]);
  const mark = (k: string) => (out.some((o) => o.startsWith(k + ' ')) ? ' ✕' : '');
  return [
    `clean wins ${pct(r.cleanWin)}${mark('cleanWin')} · rescued ${pct(r.rescued)}${mark('rescued')} · median night ${r.medianNight}${mark('medianNight')}`,
    `nights 1–6 held ${pct(r.earlyHeld)}${mark('earlyHeld')} · 7–13 held ${pct(r.midHeld)}${mark('midHeld')}`,
    `Big Nights breached ${pct(r.bigBreached)}${mark('bigBreached')} · Final Night down ${pct(r.finalDown)}${mark('finalDown')} · downs ${r.downs.toFixed(2)}${mark('downs')}`,
    out.length ? `Out of ${d} bands: ${out.join('; ')}` : `Within the ${d} bands.`,
  ];
}

/** A verdict as lines: each wave's breaches, then how the night ends. */
export function verdictLines(v: HoldVerdict): string[] {
  const n = v.plan.waves.reduce((a, w) => a + w.spawns.reduce((b, s) => b + s.count, 0), 0);
  const line = (o: HoldVerdict['alone']) =>
    (o.held ? 'hold' : `${o.breaches} wall${o.breaches === 1 ? '' : 's'} fall`) + (o.down ? ', Rook goes down' : '');
  return [
    `Night ${v.plan.night}${v.plan.big ? ' (Big Night)' : ''}: ${n} zombies in ${v.plan.waves.length} waves`,
    `Walls alone: ${line(v.alone)}`,
    `With Rook defending: ${line(v.defended)} (takes ${Math.round(v.defended.hurt)} damage after healing)`,
  ];
}

/**
 * The dev tuning panel (B57, `?tune=1`): can tonight's walls hold, and 100 seeded campaigns on the
 * current knobs against a preset's bands. Also on `window.__llTune` for the console.
 */
export function attachTunePanel(opts: { content: Content; sim: Simulation; night: string | null }): void {
  const { content, sim } = opts;
  const k: Record<Knob, number> = {
    growth: content.balance.director.budget.growth,
    bigNight: content.balance.director.bigNight,
    final: content.balance.campaign?.final.scale ?? 1,
    horde: 1,
    loot: 1,
  };
  let difficulty: Difficulty = 'normal';
  const root = document.createElement('section');
  root.setAttribute('aria-label', 'Tuning');
  root.dataset.tune = '';
  root.style.cssText =
    'position:fixed;top:8px;right:8px;z-index:60;width:340px;max-height:90vh;overflow:auto;background:#101418ee;color:#e8e4dc;font:12px/1.4 system-ui;padding:10px;border-radius:6px;pointer-events:auto';
  const out = document.createElement('pre');
  out.style.cssText = 'white-space:pre-wrap;margin:8px 0 0';
  const say = (lines: string[]) => (out.textContent = lines.join('\n'));
  const button = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.margin = '4px 4px 0 0';
    b.onclick = run;
    return b;
  };

  const hold = (): HoldVerdict | null => {
    const base = getBase(sim);
    if (!base || !opts.night) return null;
    return canHold(content, opts.night, base.id, wallsOf(base), getClock(sim)?.day() ?? 1, getNight(sim)?.plan() ?? null);
  };
  const harness = (): Report => {
    const night = opts.night ?? content.nights.all[0]?.id ?? '';
    return runHarness(tuned(content, k), night, { ...CAMPAIGN, horde: k.horde, loot: k.loot, difficulty }, 100);
  };

  const title = document.createElement('b');
  title.textContent = 'Tuning (B57)';
  root.append(title);
  for (const [key, label, min, max, step] of KNOBS) {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;gap:6px;align-items:center;margin-top:4px';
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', min: String(min), max: String(max), step: String(step), value: String(k[key]) });
    input.style.width = '70px';
    input.oninput = () => (k[key] = Number(input.value) || k[key]);
    row.append(Object.assign(document.createElement('span'), { textContent: label }), input);
    root.append(row);
  }
  const pick = document.createElement('select');
  pick.setAttribute('aria-label', 'Preset');
  for (const d of DIFFICULTIES)
    pick.append(Object.assign(document.createElement('option'), { value: d, textContent: d, selected: d === difficulty }));
  pick.onchange = () => {
    difficulty = pick.value as Difficulty;
    Object.assign(k, DIFFICULTY[difficulty]);
    root.querySelectorAll<HTMLInputElement>('input').forEach((el, i) => {
      const knob = KNOBS[i];
      if (knob) el.value = String(k[knob[0]]);
    });
  };
  root.append(
    pick,
    document.createElement('br'),
    button('Can tonight’s walls hold?', () => {
      const v = hold();
      say(v ? verdictLines(v) : ['No home base in this game.']);
    }),
    button('Run 100 campaigns', () => {
      say(['Running 100 campaigns…']);
      setTimeout(() => say(reportLines(harness(), difficulty)), 20);
    }),
    out,
  );
  document.body.append(root);
  (window as unknown as { __llTune: unknown }).__llTune = { hold, harness, knobs: k };
}
