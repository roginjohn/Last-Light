import type { FeatureModule } from '../app/featureModule';
import type { Content } from '../content';
import { FLOODLIGHT_HEIGHT } from '../assets';
import type * as PowerRender from '../render/features/power';
import { getBase, type BaseHandle } from '../sim/base';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerPower, type Power } from '../sim/power';
import { registerTraps, type Traps } from '../sim/traps';
import type { HudStore } from '../ui/store';
import { EN } from '../ui/strings/en';

const P = EN.power;

/** Which side of home a point is on, as the build card names it (north is −z). */
function sideOf(base: BaseHandle, x: number, z: number): string {
  const dx = x - base.home.x,
    dz = z - base.home.z;
  const side = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 'east' : 'west') : dz >= 0 ? 'south' : 'north';
  return (EN.build.side[side] ?? side).toLowerCase();
}

type Prompt = { key: string; text: string; detail: string; progress?: number };

/** What holding E does here for power or traps (refuel first, then rearm), or null. */
function promptAt(content: Content, base: BaseHandle, power: Power, traps: Traps, x: number, z: number): Prompt | null {
  if (base.repairable(x, z) >= 0) return null; // the repair prompt wins
  const g = power.refuelTarget();
  if (g >= 0 || power.refuelableAt(x, z) >= 0)
    return { key: 'E', text: P.refuel, detail: g >= 0 ? P.pouring : P.hold, progress: power.refuelProgress() };
  const t = traps.rearmTarget();
  const trap = t >= 0 ? t : traps.rearmableAt(x, z);
  if (trap < 0) return null;
  const name = content.structures.get(base.walls.structure[trap] ?? '').name;
  return { key: 'E', text: P.rearm(name), detail: t >= 0 ? P.rearming : P.hold, progress: traps.rearmProgress() };
}

/** Shows our prompt, or clears the prompt only if it was ours (repair and scavenging show their own). */
function prompt(hud: HudStore, content: Content, base: BaseHandle, power: Power, traps: Traps, at: { x: number; z: number } | null): void {
  const p = at ? promptAt(content, base, power, traps, at.x, at.z) : null;
  const text = hud.prompt.peek()?.text;
  if (p) hud.set(hud.prompt, p);
  else if (text === P.refuel || text?.startsWith('Rearm ')) hud.set(hud.prompt, null);
}

/**
 * Power, lights and traps (B23, GAME_PLAN §8.1, mockup 14): generators (fuel), solar panels and
 * battery banks wire themselves to pieces within reach; floodlights light the ground at night,
 * slowing zombies and showing them; spike strips, barbed wire and tripwires wait outside the walls.
 * Refuel a generator and rearm a spent trap by holding E beside it. The HUD's chips show fuel,
 * battery, lights and traps; the feed says when the generator runs dry, a tripwire rings or a Brute
 * makes for the gate. All built from build mode's Traps and Light & power tabs.
 */
export const power: FeatureModule = {
  id: 'power',
  description:
    'Power, lights and traps (B23): generator (fuel), solar, battery bank, automatic cables and a load budget; floodlights that slow zombies in their light (a capped pool of spot lights); spike strips, barbed wire and tripwire alarms with rearming; Brutes go for the gate.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, cameraFocus, quality, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim),
      rook = playerOf(sim);
    if (!base || !inv || !rook) return;
    const pw = registerPower(sim, content, base, inv, rook);
    const traps = registerTraps(sim, content, base, inv, rook);
    const name = (wall: number) => content.structures.get(base.walls.structure[wall] ?? '').name;
    const radius = (wall: number) => content.structures.get(base.walls.structure[wall] ?? '').light?.radius ?? 0;
    // Cables, floodlight spots and trap rings load in their own chunk after startup (the startup budget).
    let visuals: ReturnType<typeof PowerRender.createPowerVisuals> | null = null;
    void import('../render/features/power').then(
      (m) => (visuals = m.createPowerVisuals(scene, base, pw, traps, quality, groundHeight, radius, FLOODLIGHT_HEIGHT)),
    );
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);

    sim.events.on('power/dry', () => feed(P.feed.dry));
    sim.events.on('power/refuelled', (e) => feed(P.feed.refuelled(Math.round(e.fuel), content.balance.power.tank)));
    sim.events.on('power/lights', (e) => feed(e.lit > 0 ? P.feed.lightsOn(e.lit, e.total) : P.feed.lightsOut));
    sim.events.on('traps/alarm', (e) => feed(P.feed.alarm(sideOf(base, e.x, e.z))));
    sim.events.on('traps/spent', (e) => feed(P.feed.spent(name(e.wall))));
    sim.events.on('traps/rearmed', (e) => feed(P.feed.rearmed(name(e.wall))));
    sim.events.on('ai/gateTarget', () => feed(P.feed.brute));

    onFrame(() => {
      const focus = cameraFocus();
      visuals?.update(focus);
      const s = pw.summary(),
        t = traps.count();
      hud.set(
        hud.base,
        s.generators + s.batteries + s.lights + t.total === 0
          ? null
          : {
              fuel: s.generators ? Math.round(s.fuel * 20) / 20 : null,
              running: s.running,
              charge: s.batteries ? Math.round(s.charge * 20) / 20 : null,
              lights: s.lights ? ([s.lit, s.lights] as const) : null,
              traps: t.total ? ([t.armed, t.total] as const) : null,
            },
      );
      prompt(hud, content, base, pw, traps, focus);
    });
    debugValue('power.networks', () => pw.networks().length);
    debugValue('power.lit', () => pw.summary().lit);
    debugValue('power.fuel', () => Math.round(pw.summary().fuel * 100));
    debugValue('power.charge', () => Math.round(pw.summary().charge * 100));
    debugValue('power.running', () => pw.summary().running);
    debugValue('power.demand', () => Math.round(pw.summary().demand));
    debugValue('traps.armed', () => traps.count().armed);
    debugValue('traps.total', () => traps.count().total);
  },
};
