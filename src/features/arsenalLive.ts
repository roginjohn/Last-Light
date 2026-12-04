import type { FeatureContext } from '../app/featureModule';
import { registerArsenal } from '../sim/arsenal';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type * as ArsenalRender from '../render/features/arsenal';
import { EN_ARSENAL as T } from '../ui/strings/enArsenal';
import { feedOf } from './prompt';

/** The arsenal's body (B50): loaded after startup; mods and the raised hand ride the inventory's save. */
export function installArsenal({ sim, content, scene, hud, onFrame, groundHeight, feedback, debugValue }: FeatureContext): void {
  const inv = getInventory(sim),
    rook = playerOf(sim);
  if (!inv || !rook) return;
  const arsenal = registerArsenal(sim, content, inv, rook);
  if (!arsenal) return;

  let fx: ReturnType<typeof ArsenalRender.createArsenalFx> | null = null;
  void import('../render/features/arsenal').then((m) => (fx = m.createArsenalFx(sim, scene, arsenal, groundHeight)));

  const name = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
  const feed = feedOf(hud);
  let warned = false;
  sim.events.on('arsenal/fired', (f) => {
    fx?.fired(f.x, f.z, f.dirX, f.dirZ, f.gun);
    if (!f.gun) return;
    feedback(f.silenced ? 0.05 : 0.15, 0);
    if (!warned && !f.silenced) {
      warned = true;
      feed(T.firstShot);
    }
  });
  sim.events.on('arsenal/empty', (e) => feed(T.empty(name(e.ammo))));
  sim.events.on('arsenal/broke', (e) => feed(e.mod ? T.worn(name(e.mod), name(e.weapon)) : T.broke(name(e.weapon))));
  sim.events.on('arsenal/mod', (e) => feed(e.weapon ? T.fitted(name(e.item), name(e.weapon)) : T.noFit(name(e.item))));
  sim.events.on('arsenal/blast', (b) => {
    fx?.blast(b.x, b.z, b.radius);
    feedback(0.5, 0.05);
  });
  onFrame((dt) => fx?.update(dt));
  debugValue('arsenal', () => {
    const r = arsenal.raised();
    return `${r ? `${r.weapon} ${r.count}` : 'lowered'} · ${arsenal.projectiles().length} shots · ${arsenal.thrown().length} thrown`;
  });
}
