import type { Content } from '../../content';
import { nightBudget } from '../../sim/director/plan';
import type { DawnReport, Progression } from '../../sim/progression';
import type { Simulation } from '../../sim/simulation';
import { getClock } from '../../sim/time';
import type { DawnView, SkillsView } from '../../ui/progress/types';
import { EN } from '../../ui/strings/en';
import { levelView } from './shared';

/**
 * The Skills tab's and the dawn report's views (B20), built from the sim. A chunk of its own,
 * loaded just after startup: nothing needs them until a menu opens or dawn comes.
 */
const R = EN.progress;

export function skillsView(content: Content, p: Progression): SkillsView {
  return {
    ...levelView(p),
    trees: content.balance.progression.trees.map((t) => ({
      ...t,
      perks: content.skills.all
        .filter((k) => k.tree === t.id)
        .sort((a, b) => a.tier - b.tier)
        .map((k) => ({ id: k.id, name: k.name, effect: k.effect, tier: k.tier, taken: p.has(k.id), open: p.check(k.id) === null })),
    })),
  };
}

export function dawnView(content: Content, sim: Simulation, p: Progression, r: DawnReport): DawnView {
  const pct = Math.round(r.bonus * 100);
  const xp = r.xp.reduce((n, x) => n + x.xp, 0);
  const next = r.night + 1;
  return {
    day: (getClock(sim)?.day() ?? r.night) + 1,
    night: r.night,
    big: r.big,
    verdict: r.breaches ? R.verdict.breached(r.breaches) : R.verdict.clean,
    rows: [
      { label: R.rows.stopped, value: `${r.killed} / ${r.sent}`, tone: '' },
      {
        label: R.rows.walls,
        value: r.breached ? `${r.damaged} · ${R.rows.breached(r.breached)}` : String(r.damaged),
        tone: r.damaged || r.breached ? 'bad' : '',
      },
      { label: R.rows.bells, value: String(r.bells), tone: r.bells ? 'good' : '' },
      { label: R.rows.bonus, value: `${pct}%`, tone: pct < 100 ? 'bad' : 'good' },
    ],
    xp,
    breakdown: r.xp
      .filter((x) => x.xp > 0)
      .map((x) => `${R.breakdown[x.label] ?? x.label} ${x.xp}`)
      .join(' · '),
    level: levelView(p),
    levelsGained: r.levelAfter - r.levelBefore,
    blueprints: r.blueprints.map((id) => (content.recipes.has(id) ? content.recipes.get(id).name : id)),
    next: { night: next, big: nightBudget(content, next).big },
  };
}
