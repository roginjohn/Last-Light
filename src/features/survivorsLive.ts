import type { FeatureContext } from '../app/featureModule';
import { createSurvivorFx, type Figure } from '../render/features/survivors';
import { getBase } from '../sim/base';
import { getClock } from '../sim/time';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerSurvivors, type Survivors, type SurvivorView } from '../sim/survivors';
import type { DawnLine } from '../sim/survivors/dawn';
import { EN_SURVIVORS as S } from '../ui/strings/enSurvivors';
import type { SurvivorsView } from '../ui/survivors/types';
import { feedOf, ownPrompt, type Prompt } from './prompt';

const doing = (s: SurvivorView) => (s.activity === 'work' ? S.work[s.role] : S.activity[s.activity]);

/** The Survivors tab's view (B40, mockup 18). */
function rosterView(sv: Survivors): SurvivorsView {
  const list = sv.list();
  const w = sv.waiting();
  return {
    title: S.title(list.length, sv.beds()),
    cards: list.map((s) => ({
      name: s.name,
      role: S.role[s.role],
      does: S.does[s.role],
      doing: doing(s),
      fed: s.fed,
      bed: s.bed,
      mood: S.chip.mood[s.mood],
      injured: s.injured > 0 ? S.chip.injured(s.injured) : null,
      half: s.effect < 1,
    })),
    waiting: w ? { title: S.waiting.title(w.name, S.role[w.role]), where: S.waiting.where(w.siteName), body: S.waiting.body } : null,
  };
}

/** A dawn report row per survivor: what their night's work came to. */
const dawnRow = (l: DawnLine) => {
  const did = S.dawn[l.role](l.amount);
  const notes = [l.hungry ? S.dawn.hungry : '', l.effect < 1 ? S.dawn.half : ''].filter(Boolean).join(', ');
  return {
    label: S.dawn.label(l.name, S.role[l.role]),
    value: notes ? `${did} (${notes})` : did,
    tone: notes ? ('bad' as const) : ('good' as const),
  };
};

/** Survivors on screen: the call's prompt, the feed, the figures and their labels, the roster tab and the dawn rows. */
export function installSurvivors({ sim, content, scene, hud, onFrame, groundHeight, cameraFocus, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  if (!base || !inv || !rook) return;
  const sv = registerSurvivors(sim, content, inv, base, rook);
  if (!sv) return;
  const feed = feedOf(hud);
  const siteName = (id: string) => content.balance.radio.drop.sites.find((s) => s.id === id)?.name ?? id;
  sim.events.on('survivors/call', (e) => feed(S.feed.call(S.role[e.role], siteName(e.site))));
  sim.events.on('survivors/joined', (e) => feed(S.feed.joined(e.name, S.role[e.role])));
  sim.events.on('survivors/lost', (e) => feed(S.feed.lost(e.name)));
  sim.events.on('survivors/injured', (e) => feed(S.feed.injured(e.name)));
  let rows: ReturnType<typeof dawnRow>[] | null = null;
  sim.events.on('survivors/dawn', (e) => (rows = e.lines.map(dawnRow)));

  const overlay = document.createElement('div');
  overlay.id = 'survivor-tags';
  overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:3';
  document.body.appendChild(overlay);
  const fx = createSurvivorFx(scene, overlay, groundHeight);

  const show = ownPrompt(hud);
  const promptFor = (): Prompt | null => {
    const T = sim.c.Transform;
    const w = sv.near(T.x[rook.eid] ?? 0, T.z[rook.eid] ?? 0);
    if (!w) return null;
    if (sv.why()) return { key: '', text: S.prompt.noBed(w.name), detail: '' };
    return { key: 'E', text: S.prompt.answer(w.name), detail: S.prompt.hold, progress: sv.progress() };
  };
  let key = '';
  onFrame((dt, camera) => {
    show(promptFor());
    const figures: Figure[] = sv.list().map((s) => ({
      key: s.name,
      x: s.x,
      z: s.z,
      label: `${s.name} · ${doing(s)}`,
      down: s.activity === 'sleep' || s.activity === 'rest',
    }));
    const w = sv.waiting();
    if (w)
      figures.push({ key: `call:${w.name}`, x: w.x, z: w.z, label: `${w.name} · ${S.prompt.answer(w.name).toLowerCase()}`, down: false });
    fx.update(figures, dt, camera, cameraFocus());
    // The dawn report gets a row per survivor once it's up.
    const d = hud.dawn.peek();
    if (d && rows) [hud.dawn.value, rows] = [{ ...d, rows: [...d.rows, ...rows] }, null];
    // The Survivors tab: rebuilt while the inventory is open, when something it shows changed.
    if (hud.menu.peek() !== 'inventory' && hud.survivors.peek()) return;
    const next = `${sv.version()}|${getClock(sim)?.phase() ?? ''}|${sv
      .list()
      .map((s) => s.activity)
      .join()}`;
    if (next === key) return;
    key = next;
    hud.survivors.value = rosterView(sv);
  });
  debugValue(
    'survivors',
    () =>
      sv
        .list()
        .map((s) => `${s.name}:${s.role}:${s.activity}:${s.effect}`)
        .join(',') || 'none',
  );
  debugValue('survivors.waiting', () => sv.waiting()?.name ?? 'none');
}
