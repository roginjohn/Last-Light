import type { FeatureContext } from '../app/featureModule';
import { getBase } from '../sim/base';
import { registerHazards, type Hazards } from '../sim/hazards';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type { HudStore } from '../ui/store';
import { EN_HAZARDS as H } from '../ui/strings/enHazards';
import type * as HazardsRender from '../render/features/hazards';

type Prompt = NonNullable<HudStore['prompt']['value']>;
type Chip = NonNullable<HudStore['hazards']['value']>['chips'][number];

/** The hazards feature's body (B44: loaded after startup; its save slice waits for it). */
export function installHazards({ sim, content, scene, hud, onFrame, groundHeight, feedback, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  const rules = content.balance.hazards;
  if (!base || !inv || !rook || !rules) return;
  const hz = registerHazards(sim, content, base, inv, rook);
  if (!hz) return;

  let fx: ReturnType<typeof HazardsRender.createHazardsFx> | null = null;
  void import('../render/features/hazards').then((m) => {
    fx = m.createHazardsFx(scene, base, hz, rules.toxic.zones, groundHeight, rules.fire.blazes);
    sim.events.emit('base/changed', { wall: -1, what: 'loaded' }); // the lightning rod has its model now
  });

  const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
  const pieceName = (wall: number) => {
    const id = base.walls.structure[wall] ?? '';
    return (content.structures.has(id) ? content.structures.get(id).name : id).toLowerCase();
  };
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id).toLowerCase();
  sim.events.on('hazards/lightning', (e) => {
    fx?.strike(e.x, e.z);
    feedback(0.35, 0);
    feed(H.feed.lightning[e.hit] ?? '');
  });
  sim.events.on('hazards/fire', (e) => feed(H.feed.fire[e.what](pieceName(e.wall))));
  sim.events.on('hazards/warmth', (e) => feed(H.feed.warmth[e.level] ?? ''));
  sim.events.on('hazards/toxic', (e) => feed(e.zone ? H.feed.toxicIn(e.zone, e.masked) : H.feed.toxicOut));
  sim.events.on('hazards/tank', (e) => feed(H.feed.tank(e.count)));

  let mine: Prompt | null = null,
    chipKey = '';
  onFrame((dt) => {
    fx?.update(dt);
    const T = sim.c.Transform;
    const x = T.x[rook.eid] ?? 0,
      z = T.z[rook.eid] ?? 0;
    const water = rules.fire.water.find((it) => inv.backpack.count(it) > 0);
    mine = showPrompt(
      hud,
      mine,
      hz.dousable(x, z) >= 0 && water ? { key: 'E', text: H.douse, detail: H.douseDetail(itemName(water)) } : null,
    );
    const chips = chipsOf(hz, inv.equipment.count(rules.toxic.mask) > 0, rules.warmth.warn);
    const key = chips.map((c) => `${c.id}${c.text}${c.low}`).join('|');
    if (key === chipKey) return;
    chipKey = key;
    hud.hazards.value = chips.length ? { chips } : null;
  });
  debugValue('hazards.burning', () => hz.burning().length);
  debugValue('hazards.warmth', () => Math.round(hz.warmth() * 100) / 100);
  debugValue('hazards.toxin', () => Math.round(hz.toxin() * 100) / 100);
  debugValue('hazards.filter', () => Math.ceil(hz.filter()));
}

/** Chips for the HUD: warmth past the warning line, toxin while any, the worn mask's filter. */
function chipsOf(hz: Hazards, wearingMask: boolean, warn: number): Chip[] {
  const out: Chip[] = [];
  const w = hz.warmth();
  if (w <= -warn * 0.5) out.push({ id: 'cold', text: H.chip.cold(Math.round(-w * 100)), low: w <= -warn });
  if (w >= warn * 0.5) out.push({ id: 'hot', text: H.chip.hot(Math.round(w * 100)), low: w >= warn });
  const t = hz.toxin();
  if (t > 0.01) out.push({ id: 'toxin', text: H.chip.toxin(Math.round(t * 100)), low: t >= 0.6 });
  if (wearingMask)
    out.push(
      hz.masked()
        ? { id: 'filter', text: H.chip.filter(hz.filter()), low: hz.filter() < 15 && hz.filter() > 0 }
        : { id: 'filter', text: H.chip.noFilter, low: true },
    );
  return out;
}

/** Shows our prompt only when nothing else does; clears it only if it was ours. Returns what we show. */
function showPrompt(hud: HudStore, mine: Prompt | null, next: Prompt | null): Prompt | null {
  const current = hud.prompt.peek();
  const ours = current !== null && mine !== null && current.key === mine.key && current.text === mine.text;
  if (current !== null && !ours) return null;
  if (next) hud.set(hud.prompt, next);
  else if (ours) hud.set(hud.prompt, null);
  return next;
}
