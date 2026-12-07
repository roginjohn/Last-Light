import { query } from 'bitecs';
import type { FeatureModule } from '../app/featureModule';
import { createStealthVisuals } from '../render/features/stealth';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerStealth } from '../sim/stealth';
import { peekZombies } from '../sim/zombies';
import { EN } from '../ui/strings/en';

const S = EN.stealth;
/** Markers show for zombies within this distance of Rook (metres). */
const MARKER_RANGE = 30;

/**
 * Noise, light and stealth (B15): footsteps and the noise ring, darkness and the flashlight (L key or
 * the HUD button), silent takedowns from behind (E, prompted), and "?" / "!" over zombies that are
 * suspicious or alerted. The sim decides everything; this wires it to the HUD and the renderer.
 */
export const stealth: FeatureModule = {
  id: 'stealth',
  description:
    'Noise, light and stealth (B15): footsteps (walk quiet, sprint loud, crouch silent) with a noise ring, darkness hides an unlit Rook, the flashlight slows zombies and uses batteries (L), silent takedowns from behind (E), ? and ! markers.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, cameraFocus, debugValue, quality }) {
    const player = playerOf(sim),
      inv = getInventory(sim);
    if (!player || !inv) return;
    const st = registerStealth(sim, content, player, inv);
    const T = sim.c.Transform;
    const e = player.eid;
    const light = content.balance.stealth.flashlight;
    const beam = { on: false, range: light.range, angle: (light.angle * Math.PI) / 180 };
    // Markers ease toward the 20 Hz sim positions, so they glide with the (interpolated) zombies.
    const shown = new Map<number, { x: number; z: number }>();
    let frameDt = 0;
    const near = (o: number) => Math.hypot((T.x[o] ?? 0) - (T.x[e] ?? 0), (T.z[o] ?? 0) - (T.z[e] ?? 0)) <= MARKER_RANGE;
    const ease = (o: number) => {
      const p = shown.get(o) ?? { x: T.x[o] ?? 0, z: T.z[o] ?? 0 };
      const k = Math.min(1, frameDt * 15);
      p.x += ((T.x[o] ?? 0) - p.x) * k;
      p.z += ((T.z[o] ?? 0) - p.z) * k;
      shown.set(o, p);
      return p;
    };
    const visuals = createStealthVisuals(
      scene,
      {
        rook: () => {
          const f = cameraFocus();
          return f ? { x: f.x, z: f.z, rot: T.rot[e] ?? 0 } : null;
        },
        light: () => ((beam.on = st.flashlight().on), beam),
        loudness: () => st.loudness(),
        markers: (out) => {
          const z = peekZombies(sim);
          if (!z) return;
          const seen = new Set<number>();
          for (const o of query(sim.world, [z.Zombie])) {
            const level = z.brain.awareness(o);
            if (!level || !near(o)) continue;
            seen.add(o);
            out.push({ ...ease(o), level });
          }
          for (const o of shown.keys()) if (!seen.has(o)) shown.delete(o);
        },
      },
      groundHeight,
      quality.look.beam,
    );
    let counts = { suspicious: 0, alerted: 0 };

    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    sim.events.on('stealth/takedown', () => feed(S.done));
    sim.events.on('stealth/flashlight', ({ why }) => {
      if (why === 'flat') feed(S.flat);
      if (why === 'noBattery') feed(S.noBattery);
    });
    hud.actions.light = () => sim.commands.push('stealth/flashlight', {});

    const takedownPrompt = { key: EN.scavenge.key, text: S.takedown, detail: S.silent };
    onFrame((dt, camera) => {
      frameDt = dt;
      counts = visuals.update(dt, camera);
      const f = st.flashlight();
      hud.set(hud.light, f.worn ? { on: f.on, charge: Math.round(f.charge * 20) / 20, spares: f.spares } : null);
      // A takedown is the most urgent thing E can do: its prompt goes over looting and repairs.
      const current = hud.prompt.peek();
      if (st.takedownTarget() >= 0) hud.set(hud.prompt, takedownPrompt);
      else if (current?.text === S.takedown) hud.set(hud.prompt, null);
    });

    debugValue('stealth.light', () => {
      const f = st.flashlight();
      return f.worn ? `${f.on ? 'on' : 'off'} ${Math.round(f.charge * 100)}%` : 'none';
    });
    debugValue('stealth.loudness', () => st.loudness());
    debugValue('stealth.takedown', () => st.takedownTarget() >= 0);
    // What the AI knows near Rook, and what the markers show: these must match (B15's "done when").
    const aware = (level: 1 | 2) => {
      const z = peekZombies(sim);
      if (!z) return 0;
      let n = 0;
      for (const o of query(sim.world, [z.Zombie])) if (z.brain.awareness(o) === level && near(o)) n++;
      return n;
    };
    debugValue('ai.suspicious', () => aware(1));
    debugValue('ai.alerted', () => aware(2));
    debugValue('stealth.markers', () => `${counts.suspicious}?/${counts.alerted}!`);
  },
  onInput(input, sim) {
    if (input.light) sim.commands.push('stealth/flashlight', {});
  },
};
