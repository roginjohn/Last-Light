import type { FeatureModule } from '../app/featureModule';
import { BuildKit, supplyCrate } from '../assets';
import { getBase } from '../sim/base';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerRadio } from '../sim/radio';
import { getClock } from '../sim/time';
import { EN } from '../ui/strings/en';
import type * as RadioRender from '../render/features/radio';
import type * as RadioViews from './views/radioView';

const R = EN.radio;

/**
 * Radio events (B25, GAME_PLAN §16, mockup 19): a radio bench at home hears 2–3 messages every
 * morning: the weather report, a supply drop (a crate lands at an announced hour; loud; hold E to
 * open it) and a horde warning (tonight is heavier, from the warned side). The weather changes the
 * day: fog shortens zombies' sight, heat drains water. The inventory's Radio tab shows the messages.
 */
export const radio: FeatureModule = {
  id: 'radio',
  description:
    'Radio events (B25): a radio bench hears 2–3 messages each morning (seeded): the weather report, supply drops (a loud crate to open) and horde warnings (a heavier night from one side); daily weather (fog, heat) with real effects; the Radio tab.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, setHaze, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim),
      rook = playerOf(sim),
      clock = getClock(sim);
    if (!base || !inv || !rook || !clock) return;
    const radio = registerRadio(sim, content, base, inv, rook);
    const def = content.bases.get(base.id);
    const points = new Map(def.spawnPoints.map((p) => [p.id, { x: p.x, z: p.z }]));

    // The view builder and the crate's visuals load in their own chunks after startup.
    let views: typeof RadioViews | null = null;
    void import('./views/radioView').then((m) => (views = m));
    let fx: ReturnType<typeof RadioRender.createRadioFx> | null = null;
    const kit = new BuildKit('radio-visuals');
    void import('../render/features/radio').then((m) => (fx = m.createRadioFx(scene, radio, groundHeight, () => supplyCrate(kit))));

    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
    sim.events.on('radio/morning', (e) => feed(R.feed.morning(e.count)));
    sim.events.on('radio/weather', (e) => {
      const w = radio.weatherOf(e.weather);
      if (w && w.id !== content.balance.radio.weather.kinds[0]?.id) feed(R.feed.weather(w.name, R.effects[w.id] ?? ''));
    });
    sim.events.on('radio/landed', () => feed(R.feed.landed(radio.drop()?.name ?? '')));
    sim.events.on('radio/opened', (e) =>
      feed(e.got.length ? R.feed.opened(e.got.map((f) => `${f.count} ${itemName(f.item).toLowerCase()}`).join(', ')) : R.feed.full),
    );

    /** The crate's prompt: ours only (repair, power and scavenging show their own). */
    const cratePrompt = () => {
      const T = sim.c.Transform;
      const x = T.x[rook.eid] ?? 0,
        z = T.z[rook.eid] ?? 0;
      const text = hud.prompt.peek()?.text;
      if (radio.opening() || (radio.canOpen(x, z) && base.repairable(x, z) < 0))
        hud.set(hud.prompt, { key: 'E', text: radio.drop()?.opened ? R.more : R.open, detail: '', progress: radio.openProgress() });
      else if (text === R.open || text === R.more) hud.set(hud.prompt, null);
    };
    const hz = content.balance.hazards,
      t = content.balance.time;
    const effects = hz ? { wet: hz.warmth.wet, tankEvery: hz.tank.every, hourSeconds: (t.day + t.dusk + t.night + t.dawn) / 24 } : null;
    let key = '',
      haze = -1;
    onFrame((dt) => {
      fx?.update(dt);
      // Fog days close the fog in (also after a load, which sets the weather without a morning).
      if (radio.weather().haze !== haze) setHaze((haze = radio.weather().haze), radio.weather().smoke);
      cratePrompt();
      // The Radio tab: rebuilt while the inventory is open, when something it shows changed.
      if (hud.menu.peek() !== 'inventory' || !views) return;
      const next = `${radio.version()}|${clock.day()}|${Math.floor(clock.hour() * 4)}|${radio.hasBench()}`;
      if (next === key && hud.radio.peek()) return;
      key = next;
      hud.radio.value = views.radioView({ radio, clock, home: def.home, points, sites: content.balance.radio.drop.sites, effects });
    });
    debugValue('radio.events', () =>
      radio
        .events()
        .map((e) => e.id)
        .join(','),
    );
    debugValue('radio.weather', () => radio.weather().id);
    debugValue('radio.drop', () => {
      const d = radio.drop();
      return d ? `${d.site} ${d.landed ? (d.opened ? 'open' : 'down') : `at ${d.hour}`}` : 'none';
    });
  },
};
