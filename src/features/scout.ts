import type { FeatureModule } from '../app/featureModule';
import { BuildKit } from '../assets';
import { dog as dogRig } from '../assets/builders/dog';
import type * as ScoutRender from '../render/features/scout';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { getScavenge } from '../sim/scavenge';
import { registerScout, SCOUT_COMMANDS, type Scout, type ScoutCommand } from '../sim/scout';
import type { Simulation } from '../sim/simulation';
import type { HudStore } from '../ui/store';
import { EN } from '../ui/strings/en';

const S = EN.scout;
const menus = new WeakMap<Simulation, { hud: HudStore; scout: Scout; send: (c: ScoutCommand) => void }>();

/**
 * Scout the dog (B24, GAME_PLAN §8.6, mockup 17): found on day 2 (he waits by the shop and joins
 * when Rook comes close). G or the HUD's Scout button opens his command menu: Follow, Stay, Guard,
 * Lure, Fetch (1–5 while it's open). His nose marks loot nearby; on guard he barks at the weakest
 * wall; he eats from the stash, and his bond grows. He never dies: badly hurt, he limps home and
 * is whole again at dawn.
 */
export const scout: FeatureModule = {
  id: 'scout',
  description:
    'Scout the dog (B24): found on day 2; follow, stay, guard (barks at the weakest wall at night), lure (pulls 1–3 zombies away), fetch; his nose marks loot; bond and hunger; he never dies. G or the Scout button opens his commands.',
  defaultEnabled: true,
  install({ sim, content, bridge, scene, hud, onFrame, groundHeight, debugValue }) {
    const rook = playerOf(sim),
      inv = getInventory(sim);
    if (!rook || !inv) return;
    const dog = registerScout(sim, content, rook, inv);
    // His model and effects load in their own chunk after startup (he's found on day 2; the startup budget).
    let fx: ReturnType<typeof ScoutRender.createScoutFx> | null = null;
    void import('../render/features/scout').then((m) => {
      const kit = new BuildKit('scout-visuals');
      bridge.register(
        'scout',
        m.scoutVisual(() => dogRig(kit)),
        m.scoutAnimation(sim, dog, content),
      );
      fx = m.createScoutFx(scene, sim, dog, () => getScavenge(sim), groundHeight);
    });
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    const send = (c: ScoutCommand) => {
      sim.commands.push('scout/command', { command: c });
      hud.scoutMenu.value = false;
    };
    menus.set(sim, { hud, scout: dog, send });
    hud.actions.scout = {
      toggle: () => (hud.scoutMenu.value = dog.found() && !hud.scoutMenu.value),
      command: (c) => {
        if ((SCOUT_COMMANDS as readonly string[]).includes(c)) send(c as ScoutCommand);
      },
    };

    const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
    sim.events.on('scout/joined', () => feed(S.feed.joined));
    sim.events.on('scout/command', (e) => feed(S.feed.command(S.commands[e.command] ?? e.command)));
    sim.events.on('scout/warn', (e) => feed(S.feed.warn(e.side.charAt(0).toUpperCase() + e.side.slice(1), e.count)));
    sim.events.on('scout/lure', (e) => feed(S.feed.lure(e.count)));
    sim.events.on('scout/nothing', (e) => feed(e.what === 'lure' ? S.feed.nothingLure : S.feed.nothingFetch));
    sim.events.on('scout/fetched', (e) =>
      feed(S.feed.fetched(e.items.map((f) => `${f.count} ${itemName(f.item).toLowerCase()}`).join(', ') || 'nothing')),
    );
    sim.events.on('scout/hurt', () => feed(S.feed.hurt));
    sim.events.on('scout/recovered', () => feed(S.feed.recovered));
    sim.events.on('scout/ate', (e) => feed(S.feed.ate(itemName(e.item))));
    sim.events.on('scout/bond', (e) => feed(S.feed.bond(e.level, e.name)));

    const rules = content.balance.scout;
    onFrame((dt) => {
      fx?.update(dt);
      if (!dog.found()) {
        hud.set(hud.scout, null);
        if (hud.scoutMenu.peek()) hud.scoutMenu.value = false;
        return;
      }
      const b = dog.bond(),
        h = dog.hunger();
      hud.set(hud.scout, {
        command: dog.command(),
        doing: dog.mode(),
        hp: Math.round(dog.hp()),
        hpMax: rules.health.max,
        level: b.level,
        bond: b.name,
        bondShare: Math.round(b.share * 20) / 20,
        hunger:
          h >= rules.hunger.eatBelow ? S.hungerLevels.fed : h >= rules.hunger.hungryBelow ? S.hungerLevels.peckish : S.hungerLevels.hungry,
        hungry: h < rules.hunger.hungryBelow,
        limping: dog.limping(),
        lureIn: Math.ceil(dog.cooldown('lure')),
        fetchIn: Math.ceil(dog.cooldown('fetch')),
      });
    });
    debugValue('scout.found', () => dog.found());
    debugValue('scout.command', () => dog.command());
    debugValue('scout.mode', () => dog.mode());
    debugValue('scout.hp', () => Math.round(dog.hp()));
    debugValue('scout.bond', () => Math.round(dog.bond().points));
    debugValue('scout.marks', () => dog.marks().length);
  },
  onInput(input, sim) {
    const m = menus.get(sim);
    if (!m) return;
    if (input.scout.toggle) m.hud.scoutMenu.value = m.scout.found() && !m.hud.scoutMenu.peek();
    const c = SCOUT_COMMANDS[input.scout.pick - 1];
    if (c && m.hud.scoutMenu.peek()) m.send(c);
  },
};
