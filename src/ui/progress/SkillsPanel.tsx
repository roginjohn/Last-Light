import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { EN } from '../strings/en';
import type { LevelView, PerkView, SkillsView, TreeView } from './types';
import './progress.css';

const R = EN.progress;

/** Rook's level, the XP bar and the points to spend (mockup 11). */
export function LevelBox({ v, gained }: { v: LevelView; gained?: number }): JSX.Element {
  const pct = Math.round((v.xp / Math.max(1, v.need)) * 100);
  return (
    <div class="ll-level">
      <div class="ll-kv">
        <strong>{R.level(v.level)}</strong>
        {gained !== undefined && gained > 0 && <span class="ll-xp-chip">{R.xp(gained)}</span>}
      </div>
      <i class="ll-xpbar" role="progressbar" aria-label="XP" aria-valuemin={0} aria-valuemax={v.need} aria-valuenow={v.xp}>
        <i style={{ width: `${pct}%` }} />
      </i>
      <small>{`${v.xp} / ${v.need} XP`}</small>
    </div>
  );
}

function Perk({ p, take }: { p: PerkView; take(): void }): JSX.Element {
  const mark = p.taken ? '✓' : p.open ? '+' : String(p.tier);
  return (
    <li>
      <button
        type="button"
        class={`ll-perk${p.taken ? ' taken' : ''}${p.open ? ' open' : ''}`}
        disabled={!p.open}
        aria-pressed={p.taken}
        onClick={take}
      >
        {/* Named by what it shows, plus its state for screen readers (B56, axe). */}
        <i aria-hidden="true">{mark}</i>
        <span>
          <strong>{p.name}</strong>
          <span class="ll-sr">: </span>
          <small>{p.effect}</small>
          <span class="ll-sr">{p.taken ? ` (${R.taken})` : p.open ? '' : ` (${R.needsTier(p.tier)})`}</span>
        </span>
      </button>
    </li>
  );
}

function Tree({ t, take }: { t: TreeView; take(id: string): void }): JSX.Element {
  return (
    <section class="ll-tree" aria-label={t.name}>
      <h3>{t.name}</h3>
      <p class="ll-note">{t.description}</p>
      <ul>
        {t.perks.map((p) => (
          <Perk key={p.id} p={p} take={() => take(p.id)} />
        ))}
      </ul>
    </section>
  );
}

/**
 * The Skills tab and the dawn report's skills (B20, mockup 11): four trees of four perks. Tier n
 * opens once n − 1 perks of that tree are taken; each costs a skill point. Phones show one tree
 * at a time, picked from a segmented switch.
 */
export function SkillsPanel({ v, take, phone }: { v: SkillsView; take(id: string): void; phone: boolean }): JSX.Element {
  const [tree, setTree] = useState(v.trees[0]?.id ?? '');
  const shown = phone ? v.trees.filter((t) => t.id === tree) : v.trees;
  return (
    <div class={`ll-skills${phone ? ' phone' : ''}`}>
      <header>
        <h2>{R.skills}</h2>
        <span class={v.points ? 'll-points' : 'll-note'}>{v.points ? R.points(v.points) : R.noPoints}</span>
      </header>
      {phone && (
        <div class="ll-seg" role="tablist" aria-label={R.skills}>
          {v.trees.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === tree} onClick={() => setTree(t.id)}>
              {t.name}
            </button>
          ))}
        </div>
      )}
      <div class="ll-trees">
        {shown.map((t) => (
          <Tree key={t.id} t={t} take={take} />
        ))}
      </div>
    </div>
  );
}
