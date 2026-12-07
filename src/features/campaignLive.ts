import * as THREE from 'three';
import type { FeatureContext } from '../app/featureModule';
import { getBase } from '../sim/base';
import { registerCampaign, type Campaign } from '../sim/campaign';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { runOf } from '../sim/run';
import { feedOf, ownPrompt, type Prompt } from './prompt';

/** The campaign's text (B39). */
const C = {
  repair: (name: string) => `Repair ${name}`,
  needs: (name: string, list: string) => `${name}: repairing it takes ${list}`,
  feed: {
    mast: (name: string, n: number, of: number) =>
      of
        ? `${name} is back on the air: signal ${Math.round((Math.min(n, of) / of) * 100)}%`
        : `${name} is back on the air: another radio channel`,
    called: (night: number) => `The rescue frequency answers: hold out through night ${night}. They land at first light.`,
    arrived: 'The rescue helicopter is down at your base: get home!',
  },
  /** The objective line (B65) once the tutorial is over. */
  goal: 'Repair the relay masts',
  goalOf: (n: number, of: number) => `${n} of ${of} repaired`,
  hold: 'Hold out until the rescue lands',
};

/** The campaign on screen: E at a mast, the feed, a beacon on every repaired mast, and the ending. */
export function installCampaign({ sim, content, scene, hud, onFrame, groundHeight, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  if (!base || !inv || !rook) return;
  const c = registerCampaign(sim, content, inv, base, rook);
  if (!c) return;
  const feed = feedOf(hud);
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
  const costList = (content.balance.campaign?.mast.cost ?? []).map((x) => `${x.count} ${itemName(x.item).toLowerCase()}`).join(' · ');
  sim.events.on('campaign/mast', (e) => feed(C.feed.mast(e.name, e.repaired, e.needed)));
  sim.events.on('campaign/called', (e) => feed(C.feed.called(e.final)));
  sim.events.on('campaign/arrived', () => feed(C.feed.arrived));
  const end = (won: boolean, e: { nights: number; masts: number }) =>
    (hud.ending.value = { won, nights: e.nights, masts: e.masts, endless: runOf(sim).mode === 'endless' });
  sim.events.on('campaign/rescued', (e) => end(true, e));
  sim.events.on('campaign/lost', (e) => end(false, e));

  const show = ownPrompt(hud);
  const promptFor = (): Prompt | null => {
    const T = sim.c.Transform;
    const x = T.x[rook.eid] ?? 0,
      z = T.z[rook.eid] ?? 0;
    const m = c.near(x, z);
    if (!m) return null;
    if (c.why(x, z)) return { key: '', text: C.needs(m.name, costList), detail: '' };
    return { key: 'E', text: C.repair(m.name), detail: `hold: ${costList}`, progress: c.progress() };
  };
  const beacons = beaconsFor(scene, c, groundHeight);
  // The objective line (B65): the masts, then the wait for the rescue. The tutorial has it while it runs.
  const goal = () => {
    const t = hud.tutorial.peek();
    if (t && t.step !== 'done') return;
    const s = c.state();
    hud.set(
      hud.objective,
      s === 'playing' && c.needed()
        ? { text: C.goal, progress: C.goalOf(c.repaired(), c.needed()) }
        : s === 'waiting'
          ? { text: C.hold, progress: '' }
          : null,
    );
  };
  onFrame((dt) => {
    show(promptFor());
    beacons(dt);
    goal();
  });
  debugValue('campaign', () => `${c.repaired()}/${c.needed()} ${c.state()}${c.final() !== null ? ` final ${c.final()}` : ''}`);
}

/** A red beacon blinking on top of every repaired mast (rebuilt when one is repaired). */
function beaconsFor(scene: THREE.Scene, c: Campaign, groundHeight: (x: number, z: number) => number): (dt: number) => void {
  const mat = new THREE.MeshBasicMaterial({ color: '#ff3b2f' });
  const geo = new THREE.SphereGeometry(0.35, 10, 8);
  const group = new THREE.Group();
  group.name = 'mast-beacons';
  scene.add(group);
  let version = -1,
    t = 0;
  return (dt) => {
    t += dt;
    mat.color.setHSL(0.01, 1, 0.35 + 0.25 * (Math.sin(t * 3) > 0 ? 1 : 0));
    if (c.version() === version) return;
    version = c.version();
    group.clear();
    for (const m of c.masts())
      if (m.repaired) {
        const b = new THREE.Mesh(geo, mat);
        b.position.set(m.x, groundHeight(m.x, m.z) + 22.4, m.z); // the mast is 22 m (MAST_HEIGHT);
        group.add(b);
      }
  };
}
