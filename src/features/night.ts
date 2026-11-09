import type { FeatureModule } from '../app/featureModule';
import { createBaseVisuals } from '../render/features/base';
import { registerBase } from '../sim/base';
import { registerNight } from '../sim/base/night';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { EN } from '../ui/strings/en';

export const night: FeatureModule = {
  id: 'night',
  description:
    'The base and its nights (B10): barricade walls with HP, zombie waves at nightfall that batter them down, repair (hold E), getting up at home. `?night=first-night` jumps to just before nightfall.',
  defaultEnabled: true,
  install({ sim, content, scene, night, groundHeight, onFrame, feedback, cameraFocus, debugValue, hud }) {
    const player = playerOf(sim);
    if (!night || !player) return; // free roam (or no Rook): nothing to defend
    const nightDef = content.nights.get(night);
    const base = registerBase(sim, content, nightDef.base, player);
    const director = registerNight(sim, content, night);
    const tints = Object.fromEntries(content.structures.all.map((s) => [s.id, s.tint]));
    const stations = Object.fromEntries(
      content.structures.all.flatMap((s) => (s.model ? [[s.id, { model: s.model, depth: s.depth ?? 1 }]] : [])),
    );
    const visuals = createBaseVisuals(scene, sim, base, groundHeight, tints, stations);
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    sim.events.on('base/wallBroken', (e) => {
      const f = cameraFocus();
      if (f && Math.hypot(f.x - e.x, f.z - e.z) < 12) feedback(0.35, 0);
      feed(EN.feed.wallBreached);
    });
    sim.events.on('base/wallRebuilt', () => feed(EN.feed.wallRebuilt));
    onFrame((dt) => {
      visuals.update(dt);
      const f = cameraFocus();
      const canRepair = f !== null && base.repairable(f.x, f.z) >= 0,
        repairing = base.repairing() >= 0;
      hud.set(hud.night, {
        phase: director.phase(),
        wave: director.wave(),
        waves: director.waves,
        timeLeft: Math.ceil(director.timeLeft()), // whole seconds: the card re-renders once a second
        alive: director.alive(),
        wallsStanding: base.standing(),
        wallsTotal: base.count(),
        canRepair,
        repairing,
        backpack: (getInventory(sim)?.bags.length ?? 0) > 0,
      });
      // The repair prompt; cleared only if it's ours (scavenging shows its own, B14).
      if (canRepair || repairing)
        hud.set(hud.prompt, { key: EN.repair.key, text: EN.repair.text, detail: repairing ? EN.repair.busy : EN.repair.hold });
      else if (hud.prompt.peek()?.text === EN.repair.text) hud.set(hud.prompt, null);
    });
    debugValue('night.phase', () => director.phase());
    debugValue('night.wave', () => director.wave());
    debugValue('night.alive', () => director.alive());
    debugValue('night.spawned', () => director.spawned());
    debugValue('base.standing', () => base.standing());
  },
};
