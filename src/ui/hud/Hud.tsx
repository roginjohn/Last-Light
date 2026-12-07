import type { JSX } from 'preact';
import { EN } from '../strings/en';
import { BaseChips, HazardChips } from './BaseChips';
import { ScoutPanel } from './Scout';
import { FishingPanel } from './Fishing';
import { GardenCard } from './Garden';
import { MapHud } from './MapHud';
import { TopButtons } from './TopButtons';
import { Captions } from './Captions';
import type { HudStore } from '../store';
import { clockText, type DayPhase } from './clockText';
import { ItemIcon } from '../inventory/ItemIcon';
import { lazyComponent } from '../lazy';
import { tip } from './tip';

/** The vehicle HUD (B35) loads the first time Rook drives. */
const VehicleHud = lazyComponent(() => import('../vehicle/VehicleHud').then((m) => m.VehicleHud));
/** The tutorial's coach card (B59) loads with the tutorial. */
const Coach = lazyComponent(() => import('./Coach').then((m) => m.Coach));

const pct = (v: number, max: number) => `${Math.max(0, Math.min(100, (v / Math.max(max, 1e-6)) * 100)).toFixed(1)}%`;

function Bar(props: { value: number; max: number; color: string; label: string }): JSX.Element {
  return (
    <div
      class="ll-bar"
      role="meter"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={props.max}
      aria-valuenow={Math.round(props.value)}
    >
      <i style={{ width: pct(props.value, props.max), background: props.color }} />
    </div>
  );
}

/** Rook's level on the avatar (B20); a dot when there are skill points to spend. */
function LevelBadge({ hud }: { hud: HudStore }): JSX.Element | null {
  const l = hud.level.value;
  if (!l) return null;
  return (
    <b class={`ll-lvl${l.points ? ' points' : ''}`} title={EN.progress.levelShort(l.level)}>
      {l.level}
    </b>
  );
}

function Vitals({ hud }: { hud: HudStore }): JSX.Element {
  const v = hud.vitals.value;
  return (
    <section
      class="ll-panel ll-vitals"
      aria-label={hud.level.value ? `Vitals · ${EN.progress.levelShort(hud.level.value.level)}` : 'Vitals'}
    >
      <div class="ll-avatar" aria-hidden="true">
        R
        <LevelBadge hud={hud} />
      </div>
      <div class="ll-name">{EN.rook}</div>
      <Bar label="Health" value={v.health} max={v.healthMax} color="var(--ll-health)" />
      <Bar label="Stamina" value={v.stamina} max={v.staminaMax} color="var(--ll-stamina)" />
      <Needs hud={hud} />
      <BaseChips hud={hud} />
      <HazardChips hud={hud} />
    </section>
  );
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Food and water (B16): two short bars that pulse when low; the infection chip in Hard mode. */
function Needs({ hud }: { hud: HudStore }): JSX.Element | null {
  const n = hud.needs.value;
  if (!n) return null;
  const N = EN.needs;
  return (
    <>
      <div class="ll-needs">
        {(
          [
            ['food', N.food, n.food, n.foodMax, n.foodLevel, 'var(--ll-food)'],
            ['water', N.water, n.water, n.waterMax, n.waterLevel, 'var(--ll-water)'],
          ] as const
        ).map(([id, label, value, max, level, color]) => (
          <span key={id} class={`ll-need ${id}${level ? ` lv${level}` : ''}`} title={level ? N.levels[level] : label}>
            <Bar label={level ? `${label}: ${N.levels[level]}` : label} value={value} max={max} color={color} />
          </span>
        ))}
      </div>
      {n.infection >= 0 && (
        <span class="ll-infection" role="status">
          {n.infection > 0 ? N.infected(mmss(n.infection)) : N.infectedHurting}
        </span>
      )}
    </>
  );
}

const PHASE_COLORS = ['#8fc4e6', '#e8984f', '#34416b', '#f0c48a'] as const;

/** Sun by day, half-sun at dusk and dawn, moon at night. */
function PhaseIcon({ phase }: { phase: DayPhase }): JSX.Element {
  if (phase === 'night')
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 3a9 9 0 1 0 6 15A8 8 0 0 1 15 3z" fill="#c9d6f2" />
      </svg>
    );
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy={phase === 'day' ? 12 : 15} r="5" fill="#f2c14b" />
      {phase === 'day' &&
        [0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <rect key={a} x="11" y="1.5" width="2" height="4" rx="1" fill="#f2c14b" transform={`rotate(${a} 12 12)`} />
        ))}
      {phase !== 'day' && <rect x="2" y="16" width="20" height="2" rx="1" fill="#f2c14b" />}
    </svg>
  );
}

/** Top-centre clock (mockup 06): day and time, what's next, and the cycle bar. Night waves fill the detail line. */
/** The day bar: its phases, and where in the day it is now. */
function Cycle({ c }: { c: NonNullable<HudStore['clock']['value']> }): JSX.Element {
  return (
    <div class="ll-cycle" aria-hidden="true">
      {c.segments.map((w, i) => (
        <i key={i} style={{ width: `${(w * 100).toFixed(2)}%`, background: PHASE_COLORS[i] }} />
      ))}
      <b style={{ left: `${(c.cycle * 100).toFixed(2)}%` }} />
    </div>
  );
}

/** On phones the clock opens the map (B32, mockup 37): the top strip has no room for a Map button. */
const clockTap = (hud: HudStore): (() => void) | undefined =>
  hud.hasMap.value && hud.layout.value.sizeClass === 'phone-landscape' ? () => hud.actions.open('map') : undefined;

function ClockCard({ hud }: { hud: HudStore }): JSX.Element | null {
  const c = hud.clock.value,
    n = hud.night.value;
  if (!c && !n) return null;
  const t = clockText(c, n);
  const tap = clockTap(hud);
  return (
    <section
      class={`ll-panel ll-night${tap ? ' ll-tap' : ''}`}
      aria-label={tap ? EN.top.clockMap : 'Clock'}
      aria-live="polite"
      {...(tap ? { role: 'button', tabIndex: 0, 'data-ui-control': true, onClick: tap } : {})}
    >
      {c && (
        <strong>
          <PhaseIcon phase={c.phase} />
          {t.title}
          {c.phase === 'night' && n?.big && <em class="ll-bigtag">{n.final ? EN.night.final : EN.night.big}</em>}
        </strong>
      )}
      <span>{t.detail}</span>
      {t.hint && !n?.repairing && !n?.canRepair && <span>{` · ${t.hint}`}</span>}
      {c && <Cycle c={c} />}
      <Goal hud={hud} />
    </section>
  );
}

/** The objective line (B65): what to do next and how far along; under it a field note, while one shows. */
function Goal({ hud }: { hud: HudStore }): JSX.Element {
  const o = hud.objective.value,
    h = hud.hint.value;
  return (
    <>
      {o && (
        <p class="ll-goal" role="status">
          {o.text}
          {o.progress && <small>{` · ${o.progress}`}</small>}
        </p>
      )}
      {h && (
        <p class="ll-hint" role="note">
          <b>{h.title}</b> {h.text}
        </p>
      )}
    </>
  );
}

/** The kill and event feed (also shown in build mode, B17). */
export function Feed({ hud }: { hud: HudStore }): JSX.Element {
  return (
    <div class="ll-feed" aria-live="polite">
      {hud.feed.value.map((f) => (
        <div class="ll-panel" key={f.id}>
          {f.text}
          {f.accent && <em>{` · ${f.accent}`}</em>}
        </div>
      ))}
    </div>
  );
}

/** Before the inventory exists (or without one): five empty keys. */
const NO_QUICKBAR = [1, 2, 3, 4, 5].map((key) => ({ key, item: null, total: 0, active: false }));

function WeaponAndQuickbar({ hud }: { hud: HudStore }): JSX.Element {
  const w = hud.weapon.value;
  const quick = hud.inventory.value?.quickbar ?? NO_QUICKBAR;
  return (
    <div class="ll-bottom-left">
      <section class="ll-panel ll-weapon" aria-label="Weapon">
        {w ? <ItemIcon item={w.item} category="weapon" /> : <span aria-hidden="true" />}
        <div>{w?.name ?? EN.fists}</div>
        {w ? <Bar label="Durability" value={w.durability} max={w.durabilityMax} color="var(--ll-good)" /> : <div />}
        {w?.ammo !== undefined && (
          <small class={`ll-weapon-ammo${w.ammo === 0 ? ' out' : ''}`} data-ammo={w.ammo}>
            {EN.ammo(w.ammo, w.ammoName ?? '')}
          </small>
        )}
      </section>
      <ol class="ll-quickbar" aria-label="Quickbar">
        {quick.map((q) => (
          <li key={q.key}>
            <button
              type="button"
              class={`ll-panel ll-slot${q.active ? ' active' : ''}${q.item && q.total === 0 ? ' out' : ''}`}
              data-touch-action={`quick${q.key}`}
              aria-pressed={q.active}
              data-tip-up
              {...tip(hud, q.item?.name ?? EN.inventory.empty, String(q.key))}
            >
              {/* The name is the key, the item and the count as shown, so a spoken name matches what's seen (B56, axe). */}
              <small>{q.key}</small>
              <span class="ll-sr">{q.item?.name ?? EN.inventory.empty}</span>
              {q.item && <ItemIcon item={q.item.item} category={q.item.category} size={30} />}
              {q.item && q.total > 1 && <b>{q.total}</b>}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Desktop action buttons (M1: real buttons, so a mouse can click them). On touch the touch arc replaces them. */
function Actions({ hud }: { hud: HudStore }): JSX.Element | null {
  if (hud.inputMode.value === 'touch') return null;
  return (
    <div class="ll-actions">
      <button type="button" class="ll-panel ll-action" data-touch-action="sprint">
        {EN.sprint}
        <small>Shift</small>
      </button>
      <button type="button" class="ll-panel ll-action" data-touch-action="dodge">
        {EN.dodge}
        <small>Space</small>
      </button>
      <button type="button" class="ll-action primary" data-touch-action="attack">
        {EN.attack}
        <small>{EN.click}</small>
      </button>
    </div>
  );
}

const HandIcon = (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-label="hold" role="img">
    <path
      d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5V5a1.5 1.5 0 0 1 3 0v6m0-4.5a1.5 1.5 0 0 1 3 0V13c0 4-2.5 7-6 7-2.6 0-4-1.3-5.4-3.4L4 13.6a1.5 1.5 0 0 1 2.5-1.6L8 14"
      fill="none"
      stroke="var(--ll-accent)"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);
function Prompt({ hud }: { hud: HudStore }): JSX.Element | null {
  const p = hud.prompt.value;
  if (!p || hud.vitals.value.down) return null;
  return (
    <div class="ll-panel ll-prompt" role="status">
      {/* By touch the key means nothing: a hand, as in mockup 37 (B55); the context button does the act. */}
      <span class="ll-key">{hud.inputMode.value === 'touch' && p.key ? HandIcon : (hud.keyLabels.value[p.key] ?? p.key)}</span>
      <div>
        {p.text}
        <span>{p.detail}</span>
        {p.progress !== undefined && p.progress > 0 && (
          <i
            class="ll-progress"
            role="progressbar"
            aria-label={p.text}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(p.progress * 100)}
          >
            <i style={{ width: `${Math.round(p.progress * 100)}%` }} />
          </i>
        )}
      </div>
    </div>
  );
}

function Down({ hud }: { hud: HudStore }): JSX.Element | null {
  if (!hud.vitals.value.down) return null;
  return (
    <div class="ll-panel ll-down" role="status">
      <strong>{EN.down}</strong>
      <div class="ll-note">{EN.downDetail}</div>
    </div>
  );
}

/**
 * The wave card (B19, mockup 14): tonight's forecast at dusk, the next wave during a gap, each
 * kind with its count and where it comes from; in a gap, Ring the bell (H) calls it early.
 * Phones show the counts on one line with the bell beside them.
 */
function WaveCard({ hud }: { hud: HudStore }): JSX.Element | null {
  const w = hud.waves.value;
  if (!w) return null;
  const N = EN.night;
  const title =
    w.kind === 'next' ? `${N.nextWave} · ${mmss(w.seconds)}` : `${N.tonight} · ${w.final ? N.final : w.big ? N.big : N.waves(w.waves)}`;
  return (
    <section class={`ll-panel ll-waves${w.big ? ' big' : ''}`} aria-label={title} data-ui-control>
      <h3>{title}</h3>
      {w.kind === 'tonight' && w.big && <p class="ll-waves-big">{w.final ? N.finalLead : N.bigLead}</p>}
      <ul>
        {w.rows.map((r) => (
          <li key={r.zombie} data-zombie={r.zombie}>
            <i aria-hidden="true" />
            <span>
              {r.name}
              {r.note && <small>{` · ${r.note}`}</small>}
            </span>
            <b>{`×${r.count}`}</b>
          </li>
        ))}
      </ul>
      {w.bell && (
        <button type="button" class="ll-btn ll-bell" onClick={() => hud.actions.bell()}>
          <kbd>{N.bellKey}</kbd>
          <span>
            {N.bell}
            <small>{`: ${N.bellHint(w.bellBonus)}`}</small>
          </span>
        </button>
      )}
    </section>
  );
}

/** The item pinned with Track (B18): where it can be found, with a button to stop. */
function Tracking({ hud }: { hud: HudStore }): JSX.Element | null {
  const t = hud.tracking.value;
  if (!t) return null;
  const C = EN.craft;
  return (
    <div class="ll-panel ll-track" role="status" data-ui-control>
      <div>
        <small>{C.tracking}</small>
        <strong>{t.name}</strong>
        <span>{t.sources.length ? C.trackSources(t.sources.join(', ')) : C.trackNone}</span>
      </div>
      <button type="button" class="ll-btn" aria-label={C.stopTracking} onClick={() => hud.actions.craft.track(null)}>
        ×
      </button>
    </div>
  );
}

const coachShown = (hud: HudStore) => !!hud.tutorial.value && hud.tutorial.value.step !== 'done';
const phone = (hud: HudStore) => hud.layout.value.sizeClass.startsWith('phone');

/** The in-game HUD (mockups 06 and 16). Hidden while a menu covers the game. */
export function Hud({ hud }: { hud: HudStore }): JSX.Element {
  return (
    <div class="ll-hud">
      <Vitals hud={hud} />
      <ClockCard hud={hud} />
      <Feed hud={hud} />
      <Prompt hud={hud} />
      <FishingPanel hud={hud} />
      <Down hud={hud} />
      <Captions hud={hud} />
      {hud.vehicle.value ? (
        <VehicleHud.Lazy hud={hud} />
      ) : (
        <>
          <WeaponAndQuickbar hud={hud} />
          <Actions hud={hud} />
        </>
      )}
      <TopButtons hud={hud} />
      {/* Phones: under the vitals, where it doesn't push the minimap onto the touch buttons. */}
      {coachShown(hud) && phone(hud) && <Coach.Lazy hud={hud} />}
      <ScoutPanel hud={hud} />
      <GardenCard hud={hud} place="top" />
      <div class="ll-right">
        {coachShown(hud) && !phone(hud) && <Coach.Lazy hud={hud} />}
        <MapHud hud={hud} />
        <Tracking hud={hud} />
        <WaveCard hud={hud} />
        <GardenCard hud={hud} place="right" />
      </div>
    </div>
  );
}
