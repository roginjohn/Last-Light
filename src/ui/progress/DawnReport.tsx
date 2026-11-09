import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useFocusTrap } from '../controls';
import { EN } from '../strings/en';
import type { HudStore } from '../store';
import type { DawnView } from './types';
import { LevelBox, SkillsPanel } from './SkillsPanel';
import './progress.css';

const R = EN.progress;

/** The report itself: the night's rows, XP and level, blueprints, tonight, Start day. */
function ReportCard({ d, startDay }: { d: DawnView; startDay(): void }): JSX.Element {
  return (
    <section class="ll-dawn-card" aria-labelledby="ll-dawn-title">
      <p class="ll-eyebrow">{R.dawn(d.day)}</p>
      <h2 id="ll-dawn-title">{R.survived(d.night)}</h2>
      <p class="ll-note">{d.verdict}</p>
      <dl class="ll-dawn-rows">
        {d.rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd class={r.tone}>{r.value}</dd>
          </div>
        ))}
      </dl>
      <div class="ll-dawn-xp">
        <LevelBox v={d.level} gained={d.xp} />
        {d.breakdown && <small>{d.breakdown}</small>}
        {d.levelsGained > 0 && <p class="ll-points">{R.levelUp(d.levelsGained)}</p>}
      </div>
      {d.blueprints.length > 0 && (
        <p class="ll-dawn-bp">
          <b>{R.newBlueprint}</b>
          {` · ${d.blueprints.join(', ')}`}
        </p>
      )}
      <div class={`ll-dawn-next${d.next.big ? ' big' : ''}`}>
        <strong>{R.tonight(d.next.night, d.next.big)}</strong>
        <span>{R.tonightLine(d.next.big)}</span>
      </div>
      <button type="button" class="ll-btn primary ll-start" onClick={startDay}>
        {R.startDay(d.day)}
      </button>
    </section>
  );
}

/**
 * The dawn report (B20, mockup 11): how the night went (zombies stopped, walls, the bell, the dawn
 * bonus), the XP it earned and Rook's level, new blueprints, a word on tonight, and Start day. The
 * game waits behind it. With skill points to spend, the skill trees sit beside it (phones: a
 * Report / Skills switch).
 */
export function DawnReport({ hud, phone }: { hud: HudStore; phone: boolean }): JSX.Element | null {
  const d = hud.dawn.value;
  const skills = hud.skills.value;
  const trap = useFocusTrap<HTMLDivElement>();
  const [pane, setPane] = useState<'report' | 'skills'>('report');
  useEffect(() => trap.ref.current?.querySelector<HTMLElement>('.ll-start')?.focus(), []);
  if (!d) return null;
  const a = hud.actions.progress;
  const showSkills = !!skills && skills.points > 0;
  const report = <ReportCard d={d} startDay={a.startDay} />;
  return (
    <div class="ll-dialog-backdrop ll-dawn-backdrop" data-ui-control>
      <div
        class={`ll-dawn${phone ? ' phone' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ll-dawn-title"
        ref={trap.ref}
        onKeyDown={trap.onKeyDown}
      >
        {phone && showSkills && (
          <div class="ll-seg" role="tablist" aria-label={R.dawn(d.day)}>
            <button type="button" role="tab" aria-selected={pane === 'report'} onClick={() => setPane('report')}>
              {R.survived(d.night)}
            </button>
            <button type="button" role="tab" aria-selected={pane === 'skills'} onClick={() => setPane('skills')}>
              {`${R.skills} · ${skills.points}`}
            </button>
          </div>
        )}
        {(!phone || pane === 'report' || !showSkills) && report}
        {showSkills && (!phone || pane === 'skills') && <SkillsPanel v={skills} take={a.perk} phone={phone} />}
      </div>
    </div>
  );
}
