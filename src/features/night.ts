import type { FeatureModule } from '../app/featureModule';
import type { Content } from '../content';
import { createBaseVisuals } from '../render/features/base';
import { registerBase, type BaseHandle } from '../sim/base';
import { registerNight, type NightHandle, type PlannedWave } from '../sim/director';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type { Simulation } from '../sim/simulation';
import { getClock } from '../sim/time';
import type { NightStatus } from '../ui/hud/clockText';
import type { WaveCardView } from '../ui/hud/waveTypes';
import { EN } from '../ui/strings/en';

const N = EN.night;
const bells = new WeakMap<Simulation, () => void>();

/** Which side of home a point is on (north is −z), as build mode names walls. */
function sideOf(base: BaseHandle, x: number, z: number): string {
  const dx = x - base.home.x,
    dz = z - base.home.z;
  return EN.build.side[Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 'east' : 'west') : dz >= 0 ? 'south' : 'north'] ?? '';
}

/** One row per zombie kind: how many, and where from (massing at a side, flanking, at the gate). */
function rows(content: Content, base: BaseHandle, nightId: string, waves: readonly PlannedWave[]): WaveCardView['rows'] {
  const points = content.bases.get(content.nights.get(nightId).base).spawnPoints;
  const by = new Map<string, Map<string, number>>();
  for (const w of waves)
    for (const s of w.spawns) {
      const m = by.get(s.zombie) ?? new Map<string, number>();
      m.set(s.point, (m.get(s.point) ?? 0) + s.count);
      by.set(s.zombie, m);
    }
  return [...by].map(([zombie, at]) => {
    const behavior = content.zombies.get(zombie).behavior;
    const [point] = [...at].sort((a, b) => b[1] - a[1])[0] ?? [''];
    const p = points.find((q) => q.id === point);
    const note = behavior === 'runner' ? N.flanking : behavior === 'brute' ? N.atGate : p ? N.massing(sideOf(base, p.x, p.z)) : '';
    return { zombie, name: N.plural[zombie] ?? content.zombies.get(zombie).name, count: [...at.values()].reduce((a, b) => a + b, 0), note };
  });
}

/** The wave card: tonight's forecast at dusk, the next wave during a gap. */
function card(content: Content, base: BaseHandle, director: NightHandle, nightId: string, sim: Simulation): WaveCardView | null {
  const plan = director.plan();
  const clock = getClock(sim);
  if (!plan || !clock) return null;
  const next = director.next();
  const dusk = clock.phase() === 'dusk';
  if (!next && !dusk) return null;
  const list = next ? [next] : plan.waves;
  const r = rows(content, base, nightId, list);
  return {
    kind: next ? 'next' : 'tonight',
    night: plan.night,
    big: plan.big,
    final: !!plan.final,
    seconds: Math.ceil(next ? director.timeLeft() : clock.phaseLeft()),
    rows: r,
    total: r.reduce((n, x) => n + x.count, 0),
    waves: plan.waves.length,
    bell: !!next,
    bellBonus: Math.round(content.balance.director.bell.xpBonus * 100),
  };
}

const zombiesIn = (waves: readonly PlannedWave[]) => waves.reduce((n, w) => n + w.spawns.reduce((m, s) => m + s.count, 0), 0);

/** The clock card's night line (B10, B19). */
function status(sim: Simulation, base: BaseHandle, director: NightHandle, canRepair: boolean, repairing: boolean): NightStatus {
  const plan = director.plan();
  return {
    phase: director.phase(),
    night: plan?.night ?? getClock(sim)?.day() ?? 1,
    big: plan?.big ?? false,
    final: !!plan?.final,
    wave: director.wave(),
    waves: director.waves(),
    timeLeft: Math.ceil(director.timeLeft()), // whole seconds: the card re-renders once a second
    alive: director.alive(),
    wallsStanding: base.standing(),
    wallsTotal: base.count(),
    canRepair,
    repairing,
    backpack: (getInventory(sim)?.bags.length ?? 0) > 0,
  };
}

/** Feed lines for the night: breaches and wrecked stations, rebuilt walls, the forecast, the bell and the dawn tally. */
function narrate(
  sim: Simulation,
  content: Content,
  base: BaseHandle,
  director: NightHandle,
  feed: (text: string) => void,
  near: (p: { x: number; z: number }) => boolean,
  shake: () => void,
): void {
  const pct = (x: number) => Math.round(x * 100);
  sim.events.on('base/wallBroken', (e) => {
    if (near(e)) shake();
    const id = base.walls.structure[e.wall] ?? '';
    feed(base.walls.station[e.wall] ? N.feed.stationWrecked(content.structures.get(id).name) : EN.feed.wallBreached);
  });
  sim.events.on('base/wallRebuilt', () => feed(EN.feed.wallRebuilt));
  sim.events.on('night/forecast', (e) => {
    const plan = director.plan();
    if (plan) feed(N.feed.forecast(e.night, zombiesIn(plan.waves), plan.waves.length));
    if (e.big) feed(N.feed.big);
  });
  sim.events.on('night/bell', () => feed(N.feed.bell));
  sim.events.on('night/breach', (e) => feed(N.feed.breach(pct(director.bonus()), e.stationsHit)));
  sim.events.on('night/dawn', (e) => feed(N.feed.dawn(e.night, e.killed, e.breaches, pct(e.bonus))));
}

/**
 * The base and its nights (B10; the night director since B19). Nightfall brings the waves the dusk
 * forecast showed; the wave card shows the forecast at dusk and the next wave during a gap, where
 * the bell (H, or the card's button) calls it early. Breaches, the bell and the dawn tally go to the feed.
 */
export const night: FeatureModule = {
  id: 'night',
  description:
    'The base and its nights (B10, B19): walls with HP, repair (hold E), and the night director: a dusk forecast, 2–3 waves on a sawtooth with a Big Night every 7th, the bell (H) for an early wave, breach costs and a dawn tally. `?night=first-night` jumps to just before nightfall; `?day=7` picks the night.',
  defaultEnabled: true,
  install({ sim, content, scene, night, groundHeight, onFrame, feedback, cameraFocus, debugValue, hud }) {
    const player = playerOf(sim);
    if (!night || !player) return; // free roam (or no Rook): nothing to defend
    const nightDef = content.nights.get(night);
    const base = registerBase(sim, content, nightDef.base, player);
    const director = registerNight(sim, content, night);
    // The siege simulation (B38) loads just after startup; until it does, a night away is real.
    void import('../sim/siege').then((m) => m.enableSiege(sim));
    const tints = Object.fromEntries(content.structures.all.map((s) => [s.id, s.tint]));
    const stations = Object.fromEntries(
      content.structures.all.flatMap((s) => (s.model ? [[s.id, { model: s.model, depth: s.depth ?? 1 }]] : [])),
    );
    const visuals = createBaseVisuals(scene, sim, base, groundHeight, tints, stations);
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    narrate(
      sim,
      content,
      base,
      director,
      feed,
      (f) => {
        const at = cameraFocus();
        return !!at && Math.hypot(at.x - f.x, at.z - f.z) < 12;
      },
      () => feedback(0.35, 0),
    );
    const ring = () => sim.commands.push('night/bell', {});
    hud.actions.bell = ring;
    bells.set(sim, ring);

    onFrame((dt) => {
      visuals.update(dt);
      const f = cameraFocus();
      const canRepair = f !== null && base.repairable(f.x, f.z) >= 0,
        repairing = base.repairing() >= 0;
      hud.set(hud.night, status(sim, base, director, canRepair, repairing));
      const c = card(content, base, director, night, sim);
      if (!c) hud.set(hud.waves, null);
      else if (JSON.stringify(c) !== JSON.stringify(hud.waves.peek())) hud.waves.value = c;
      // The repair prompt; cleared only if it's ours (scavenging shows its own, B14).
      if (canRepair || repairing)
        hud.set(hud.prompt, { key: EN.repair.key, text: EN.repair.text, detail: repairing ? EN.repair.busy : EN.repair.hold });
      else if (hud.prompt.peek()?.text === EN.repair.text) hud.set(hud.prompt, null);
    });
    debugValue('night.phase', () => director.phase());
    debugValue('night.wave', () => director.wave());
    debugValue('night.alive', () => director.alive());
    debugValue('night.spawned', () => director.spawned());
    debugValue('night.number', () => director.plan()?.night ?? 'none');
    debugValue('night.big', () => director.plan()?.big ?? false);
    debugValue('night.forecast', () => {
      const plan = director.plan();
      return plan ? plan.waves.map((w) => w.spawns.map((s) => `${s.count} ${s.zombie}@${s.point}`).join(', ')).join(' | ') : 'none';
    });
    debugValue('night.breaches', () => director.breaches());
    debugValue('night.bells', () => director.bells());
    debugValue('night.loud', () => Math.round(director.loudSeconds()));
    debugValue('base.standing', () => base.standing());
  },
  onInput(input, sim) {
    if (input.bell) bells.get(sim)?.();
  },
};
