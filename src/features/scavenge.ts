import type { FeatureModule } from '../app/featureModule';
import { createNodeVisuals } from '../render/features/scavenge';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerScavenge } from '../sim/scavenge';
import { EN } from '../ui/strings/en';

const S = EN.scavenge;
type Prompt = { key: string; text: string; detail: string; progress?: number };
const samePrompt = (a: Prompt | null, b: Prompt | null) =>
  !!a && !!b && a.key === b.key && a.text === b.text && a.detail === b.detail && a.progress === b.progress;

/**
 * Scavenging (B14, GAME_PLAN §9): the street's containers and gather nodes, looted or gathered by
 * holding E (or the context button on touch). The prompt says what it is, what tool it needs or
 * whether the backpack is full, and fills while held; finds go to the feed. Trees, brush and rocks
 * are drawn here (living or spent) instead of in the baked street.
 */
export const scavenge: FeatureModule = {
  id: 'scavenge',
  description:
    'Scavenging (B14): containers and gather nodes on the street with tool tiers (crowbar, axe, pickaxe, wrench); hold E to loot or gather; it makes noise; things restock and grow back.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, debugValue }) {
    const player = playerOf(sim),
      inv = getInventory(sim);
    if (!player || !inv) return;
    const sc = registerScavenge(sim, content, player, inv);
    const nodes = createNodeVisuals(scene, sc.sites, sc.version, groundHeight);
    sim.collision.addBoxes(nodes.colliders);
    const name = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
    let found = '';
    const feed = (text: string) => {
      found = text;
      hud.pushFeed(text, '', performance.now() / 1000);
    };
    sim.events.on('scavenge/looted', ({ site, got, left }) => {
      const what = sc.sites[site]?.kind.name.toLowerCase() ?? '';
      if (got.length) feed(S.got(got.map((g) => `+${g.count} ${name(g.item)}`)));
      if (left > 0) feed(S.left(left, what));
      else if (!got.length) feed(S.nothing(what));
    });

    let mine: Prompt | null = null;
    onFrame(() => {
      nodes.update();
      const s = sc.sites[sc.target()];
      const current = hud.prompt.peek();
      const ours = current === null || samePrompt(current, mine);
      if (!s || !ours) {
        if (mine && samePrompt(current, mine)) hud.set(hud.prompt, null);
        mine = null;
        return;
      }
      const blocked = sc.blocked();
      const progress = Math.round(sc.progress() * 20) / 20; // 5% steps: a re-render every few frames, not every frame
      const detail =
        blocked === 'tool' ? (S.needs[s.kind.tool ?? ''] ?? '') : blocked === 'full' ? S.full : progress > 0 ? S.working : S.hold;
      mine = { key: S.key, text: `${s.kind.verb} ${s.kind.name.toLowerCase()}`, detail, progress };
      hud.set(hud.prompt, mine);
    });
    debugValue('scavenge.target', () => {
      const s = sc.sites[sc.target()];
      return s ? `${s.kind.id} ${s.state}` : 'none';
    });
    debugValue('scavenge.spent', () => sc.sites.filter((s) => s.state === 'spent').length);
    debugValue('scavenge.found', () => found); // the last find (the feed line fades after a few seconds)
  },
};
