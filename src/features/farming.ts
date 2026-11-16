import type { FeatureModule } from '../app/featureModule';
import type { Content } from '../content';
import { getBase } from '../sim/base';
import { registerFarming, type FarmAction, type Farming } from '../sim/farming';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type { GardenView } from '../ui/farming/types';
import type { HudStore } from '../ui/store';
import { EN } from '../ui/strings/en';
import type * as FarmingRender from '../render/features/farming';

const F = EN.farming;
type Prompt = NonNullable<HudStore['prompt']['value']>;

/**
 * Farming (B28, GAME_PLAN §11, mockup 27): garden beds (build mode's Food & water tab) grow lettuce,
 * potatoes, corn and pumpkins over in-game days while watered. E at a bed plants, waters (with a full
 * watering can) or harvests; at the lake or river it fills the can. Rain waters every bed. The bed
 * card shows the crop, growth, water and harvest, and the seeds to choose from on an empty bed.
 */
export const farming: FeatureModule = {
  id: 'farming',
  description:
    'Farming (B28): garden beds (6 plants) for lettuce, potatoes, corn and pumpkins; plant, water (a watering can filled at the lake or river) and harvest with E; growth over in-game days while watered; rain waters every bed; seeds from the stash, scavenging, supply drops and harvests; zombies trample crops; the bed card.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, cameraFocus, quality, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim),
      rook = playerOf(sim);
    if (!base || !inv || !rook) return;
    const farm = registerFarming(sim, content, base, inv, rook);
    hud.actions.farming = { choose: (crop) => sim.commands.push('farming/choose', { crop }) };

    // The crops and the rain load in their own chunk after startup.
    let fx: ReturnType<typeof FarmingRender.createFarmingFx> | null = null;
    void import('../render/features/farming').then(
      (m) => (fx = m.createFarmingFx(scene, base, farm, groundHeight, cameraFocus, quality.grassDensity >= 0.4)),
    );

    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
    const cropName = (id: string) => content.balance.farming.crops.find((c) => c.id === id)?.name ?? id;
    sim.events.on('farming/planted', (e) => feed(F.feed.planted(e.plants, cropName(e.crop))));
    sim.events.on('farming/harvested', (e) =>
      feed(F.feed.harvested(e.items.map((f) => `${f.count} ${itemName(f.item).toLowerCase()}`).join(', '))),
    );
    sim.events.on('farming/watered', () => feed(F.feed.watered));
    sim.events.on('farming/filled', () => feed(F.feed.filled));
    sim.events.on('farming/ready', (e) => feed(F.feed.ready(cropName(e.crop))));
    sim.events.on('farming/trampled', () => feed(F.feed.trampled));
    sim.events.on('farming/rained', () => feed(F.feed.rained));
    let dryAt = -Infinity;
    sim.events.on('farming/dry', () => {
      const now = performance.now() / 1000;
      if (now - dryAt > 30) [dryAt] = [now, feed(F.feed.dry)]; // once for a batch of beds drying together
    });

    let mine: Prompt | null = null,
      cardKey = '';
    onFrame((dt) => {
      fx?.update(dt);
      const T = sim.c.Transform;
      const x = T.x[rook.eid] ?? 0,
        z = T.z[rook.eid] ?? 0;
      mine = showPrompt(hud, mine, promptFor(content, farm, farm.actionAt(x, z)));
      const bed = farm.bedNear(x, z);
      const key = bed < 0 ? '' : `${bed}|${farm.version()}|${inv.version()}`;
      if (key === cardKey) return;
      cardKey = key;
      hud.garden.value = bed < 0 ? null : cardFor(content, farm, bed);
    });
    debugValue('farming.beds', () => farm.beds().length);
    debugValue('farming.bed', () => {
      const b = farm.beds()[0];
      const v = b === undefined ? null : farm.bed(b);
      return v ? `${v.crop?.id ?? 'empty'} ${v.stage} ${Math.round(v.water * 100)}` : 'none';
    });
    debugValue('farming.can', () => farm.can());
    debugValue('farming.rain', () => farm.raining());
  },
};

/** Shows our prompt only when nothing else does; clears it only if it was ours. Returns what we show. */
function showPrompt(hud: HudStore, mine: Prompt | null, next: Prompt | null): Prompt | null {
  const current = hud.prompt.peek();
  const ours = current !== null && mine !== null && current.key === mine.key && current.text === mine.text;
  if (current !== null && !ours) return null;
  if (next) hud.set(hud.prompt, next);
  else if (ours) hud.set(hud.prompt, null);
  return next;
}

/** "E · Plant potatoes", "E · Water", "E · Harvest corn", "E · Fill can". */
function promptFor(content: Content, farm: Farming, a: FarmAction | null): Prompt | null {
  if (!a) return null;
  if (a.kind === 'fill') return { key: 'E', text: F.act.fill ?? '', detail: F.detail.fill };
  const b = farm.bed(a.bed);
  if (a.kind === 'water') return { key: 'E', text: F.act.water ?? '', detail: F.detail.water(Math.round((b?.water ?? 0) * 100)) };
  if (a.kind === 'harvest' && b?.crop)
    return {
      key: 'E',
      text: `${F.act.harvest} ${b.crop.name.toLowerCase()}`,
      detail: F.detail.harvest(yieldText(content, b.crop, b.plants)),
    };
  const seeds = farm.seeds();
  const pick = seeds.find((s) => s.crop.id === farm.chosen()) ?? seeds[0];
  if (!pick) return null;
  const n = Math.min(content.balance.farming.spots, pick.count);
  return { key: 'E', text: `${F.act.plant} ${pick.crop.name.toLowerCase()}`, detail: F.detail.plant(n) };
}

type Crop = Content['balance']['farming']['crops'][number];
const yieldText = (content: Content, crop: Crop, plants: number) =>
  F.yield(
    crop.yield * plants,
    (content.items.has(crop.item) ? content.items.get(crop.item).name : crop.item).toLowerCase(),
    Math.round(crop.seedsBack * plants),
  );

/** The bed card: crop, status, growth, water, harvest; the seed picker on an empty bed. */
function cardFor(content: Content, farm: Farming, bed: number): GardenView | null {
  const b = farm.bed(bed);
  if (!b) return null;
  if (!b.crop) {
    const seeds = farm.seeds();
    const chosen = seeds.some((s) => s.crop.id === farm.chosen()) ? farm.chosen() : seeds[0]?.crop.id;
    return {
      title: F.bed,
      status: seeds.length ? F.empty : F.noSeeds,
      alert: false,
      growth: -1,
      water: b.water,
      yield: '',
      seeds: seeds.map((s) => ({ id: s.crop.id, name: s.crop.name, count: s.count, selected: s.crop.id === chosen })),
    };
  }
  const ready = b.stage === 3;
  const day = Math.min(b.crop.days, Math.floor(b.grown * b.crop.days) + 1);
  return {
    title: `${b.crop.name} · ${b.plants}`,
    status: ready ? F.ready : b.water <= 0 ? F.dry : F.growing(day, b.crop.days),
    alert: ready || b.water <= 0,
    growth: b.grown,
    water: b.water,
    yield: yieldText(content, b.crop, b.plants),
    seeds: null,
  };
}
