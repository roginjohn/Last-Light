import { hasComponent } from 'bitecs';
import type { FeatureModule } from '../app/featureModule';
import { createCombatFx } from '../render/features/combatFx';

export const combatFx: FeatureModule = {
  id: 'combat-fx',
  description: 'Hit feedback (B08): screen shake, hit-stop, blood (Off/Low/Full setting) or dust, decals and damage numbers.',
  defaultEnabled: true,
  install({ sim, content, scene, settings, groundHeight, onFrame, feedback, debugValue }) {
    const overlay = document.createElement('div');
    overlay.id = 'fx-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:4';
    document.body.appendChild(overlay);
    const fx = createCombatFx(scene, content, settings, groundHeight, overlay);
    let hits = 0,
      kills = 0;
    sim.events.on('combat/hit', (e) => {
      hits++;
      if (e.killed && !hasComponent(sim.world, e.target, sim.c.Prey)) kills++; // zombies killed (not Rook going down)
      const tier = content.balance.combat.feedback[e.tier];
      feedback(tier.trauma, tier.hitStop);
      fx.onHit(e);
    });
    // Deaths without a blow (traps, B23): count the kill and play a modest burst — no damage number,
    // no camera shake (the kill may be far off at the wall). Hit deaths already burst via their hit.
    sim.events.on('combat/death', (d) => {
      if (d.cause === 'hit') return;
      if (!hasComponent(sim.world, d.target, sim.c.Prey)) kills++;
      fx.onHit({
        attacker: d.attacker,
        target: d.target,
        damage: 0,
        crit: false,
        killed: true,
        x: d.x,
        z: d.z,
        dirX: 0,
        dirZ: 1,
        tier: 'medium',
        weapon: 'trap',
      });
    });
    onFrame((dt, camera) => fx.update(dt, camera, overlay.clientWidth, overlay.clientHeight));
    debugValue('combat.hits', () => hits);
    debugValue('combat.kills', () => kills);
    debugValue('fx.particles', () => fx.particles.liveCount);
    debugValue('fx.decals', () => fx.decals.count);
  },
};
