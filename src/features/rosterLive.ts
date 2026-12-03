import type { FeatureContext } from '../app/featureModule';
import type { Content } from '../content';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerRoster, type Roster } from '../sim/roster';
import type { FieldGuideView } from '../ui/roster/types';
import { EN_ROSTER as R } from '../ui/strings/enRoster';
import type * as RosterRender from '../render/features/roster';

/** The roster feature's body (B45: loaded after startup; its save slice waits for it). */
export function installRoster({ sim, content, scene, bridge, hud, onFrame, groundHeight, feedback, debugValue }: FeatureContext): void {
  const inv = getInventory(sim),
    rook = playerOf(sim);
  const rules = content.balance.roster;
  if (!inv || !rook || !rules) return;
  const roster = registerRoster(sim, content, rook, inv);
  if (!roster) return;

  let fx: ReturnType<typeof RosterRender.createRosterFx> | null = null;
  void import('../render/features/roster').then((m) => (fx = m.createRosterFx(scene, bridge, sim, content, groundHeight)));

  const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
  const name = (id: string) => (content.zombies.has(id) ? content.zombies.get(id).name : id);
  sim.events.on('roster/crawler', (e) => {
    if (e.grab) feedback(0.4, 0.08);
    feed(e.grab ? R.feed.grab : R.feed.found);
  });
  sim.events.on('roster/screamer', (e) => feed(e.what === 'draw' ? R.feed.draw : R.feed.cut));
  sim.events.on('roster/shriek', (e) => {
    fx?.shriek(e.x, e.z, rules.screamer.radius);
    feedback(0.2, 0);
    feed(R.feed.shriek(e.called));
  });
  sim.events.on('roster/cloud', (e) => {
    fx?.cloud(e.x, e.z, e.radius, e.seconds);
    feed(R.feed.cloud);
  });
  sim.events.on('roster/gassed', (e) => feed(R.feed.gassed(e.masked)));
  sim.events.on('roster/met', (e) => feed(R.feed.met(name(e.zombie))));
  sim.events.on('roster/horde', (e) => feed(e.what === 'spotted' ? R.feed.horde.spotted(e.size) : R.feed.horde[e.what]));
  // The radio warns as the zombies change (GAME_PLAN §7): at dusk of the night it starts.
  sim.events.on('night/forecast', (e) => {
    for (const ev of rules.evolve) if (ev.night === e.night) feed(R.evolve[ev.id] ?? '');
  });

  let guideAt = -1;
  onFrame((dt) => {
    fx?.update(dt);
    if (roster.version() === guideAt) return;
    guideAt = roster.version();
    hud.set(hud.roster, guideView(roster, content));
  });
  debugValue('roster.hidden', () => roster.crawlers.hiddenCount());
  debugValue('roster.shrieks', () => roster.screamers.shrieks());
  debugValue('roster.clouds', () => roster.clouds().length);
  debugValue('roster.met', () => [...roster.met()].join(','));
  debugValue('roster.hordes', () =>
    roster.hordes
      .list()
      .map((h) => `${Math.round(h.x)}:${Math.round(h.z)}:${h.size}${h.spotted ? 's' : ''}`)
      .join(' '),
  );
}

/** The field guide: every type the text covers that the content has, in the guide's order. */
function guideView(roster: Roster, content: Content): FieldGuideView {
  const G = R.guide;
  const met = roster.met();
  const rows = Object.entries(G.entries)
    .filter(([id]) => content.zombies.has(id))
    .map(([id, e]) => ({
      id,
      name: content.zombies.get(id).name,
      met: met.has(id),
      threat: e.threat,
      threatLabel: G.threat(e.threat),
      role: met.has(id) ? e.role : G.unknown,
      counter: e.counter,
    }));
  return { title: G.title, summary: G.met(rows.filter((r) => r.met).length, rows.length), counterLabel: G.counter, rows };
}
