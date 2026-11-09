import type { JSX } from 'preact';
import { LevelBox } from '../progress/SkillsPanel';
import type { SkillsView } from '../progress/types';
import { EN } from '../strings/en';

const R = EN.progress;

/** The pause menu's Character page (B20): Rook's level and XP, points to spend, and the perks taken, by tree. */
export function Character({ v }: { v: SkillsView }): JSX.Element {
  const trees = v.trees.map((t) => ({ ...t, taken: t.perks.filter((p) => p.taken) })).filter((t) => t.taken.length > 0);
  return (
    <div class="ll-character">
      <LevelBox v={v} />
      <p class={v.points ? 'll-points' : 'll-note'}>
        {v.points ? `${R.points(v.points)} · ${EN.top.inventory} → ${R.skills}` : R.noPoints}
      </p>
      {trees.map((t) => (
        <section key={t.id} aria-label={t.name}>
          <h3>{t.name}</h3>
          <ul>
            {t.taken.map((p) => (
              <li key={p.id}>
                <strong>{p.name}</strong>
                <small>{` · ${p.effect}`}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
