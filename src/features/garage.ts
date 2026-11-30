import type { FeatureModule } from '../app/featureModule';
import { getBase } from '../sim/base';
import { registerGarage } from '../sim/garage';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { EN } from '../ui/strings/en';
import type * as GarageRender from '../render/features/garage';
import type * as GarageViews from './views/garageView';

const G = EN.garage;

/**
 * The Garage and part slots (B34, GAME_PLAN §13, mockup 25): a Garage station at home builds vehicles
 * from parts in slots. The bicycle starts from a crafted frame; the pickup is restored from Rusty,
 * a donor at Hale Farm (hold E beside it with a wrench). The inventory's Garage tab fits and takes off
 * parts and shows each vehicle's stats; the lift draws the vehicles at home with the parts they have.
 */
export const garage: FeatureModule = {
  id: 'garage',
  description:
    'The Garage (B34): a station that builds vehicles from parts in slots (quality, durability, stats, required slots); a bicycle from a crafted frame, a pickup restored from a donor in the world; the Garage tab.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim),
      rook = playerOf(sim);
    if (!base || !inv || !rook) return;
    const g = registerGarage(sim, content, inv, base, rook);

    // The tab's view and the vehicles' models load in their own chunks after startup.
    let views: typeof GarageViews | null = null;
    void import('./views/garageView').then((m) => (views = m));
    let fx: ReturnType<typeof GarageRender.createGarageFx> | null = null;
    void import('../render/features/garage').then((m) => (fx = m.createGarageFx(scene, g, base.home, groundHeight)));

    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
    const nameOf = (uid: number) => g.vehicles().find((x) => x.uid === uid)?.name ?? '';
    sim.events.on('garage/stripped', (e) => feed(G.feed.stripped(e.name)));
    sim.events.on('garage/started', (e) => {
      if (content.balance.vehicles.vehicles.find((x) => x.id === e.vehicle)?.obtained === 'craft') feed(G.feed.started(e.name));
    });
    sim.events.on('garage/fitted', (e) => feed(G.feed.fitted(itemName(e.item), nameOf(e.uid))));
    sim.events.on('garage/removed', (e) => feed(G.feed.removed(itemName(e.item), e.where)));
    sim.events.on('garage/ready', (e) => feed(G.feed.ready(e.name)));

    hud.actions.garage = {
      install: (vehicle, slot, item) => sim.commands.push('garage/install', { vehicle, slot, item }),
      remove: (vehicle, slot) => sim.commands.push('garage/remove', { vehicle, slot }),
      cancel: () => sim.commands.push('garage/cancel', {}),
      start: (frame) => sim.commands.push('garage/start', { frame }),
    };

    /** The donor's prompt: ours only (repair, power and scavenging show their own). */
    let ours = '';
    const stripPrompt = () => {
      const T = sim.c.Transform;
      const x = T.x[rook.eid] ?? 0,
        z = T.z[rook.eid] ?? 0;
      const d = g.donors.near(x, z);
      if (d && base.repairable(x, z) < 0) {
        const why = g.donors.why(x, z);
        ours = why ? G.why[why](d.name) : G.strip(d.name);
        hud.set(hud.prompt, { key: why ? '' : 'E', text: ours, detail: '', progress: g.donors.progress() });
      } else if (ours) {
        if (hud.prompt.peek()?.text === ours) hud.set(hud.prompt, null);
        ours = '';
      }
    };
    /** The tab shows once vehicles are known about: the tech, a garage or a vehicle. */
    const shown = () => g.knows('vehicles') || g.hasGarage() || g.vehicles().length > 0;
    let key = '';
    onFrame((dt) => {
      fx?.update(dt);
      stripPrompt();
      if (hud.menu.peek() !== 'inventory' || !views) return;
      if (!shown()) return void (hud.garage.peek() && (hud.garage.value = null));
      const next = `${g.version()}|${inv.version()}|${Math.floor((g.job()?.progress ?? 0) * 4)}`;
      if (next === key && hud.garage.peek()) return;
      key = next;
      hud.garage.value = views.garageView(content, g);
    });
    debugValue('garage.vehicles', () =>
      g
        .vehicles()
        .map((x) => `${x.name}:${Object.keys(x.parts).length}${g.missing(x.uid).length === 0 ? ':ready' : ''}`)
        .join(','),
    );
    debugValue('garage.job', () => {
      const j = g.job();
      return j ? `${j.kind} ${j.slot} ${Math.round((j.progress / j.time) * 100)}%` : 'none';
    });
  },
};
