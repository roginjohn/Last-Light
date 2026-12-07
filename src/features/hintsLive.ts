import * as v from 'valibot';
import type { FeatureContext } from '../app/featureModule';
import { persist } from '../sim/persist';
import { getClock } from '../sim/time';
import type { FieldNote } from '../ui/hud/tutorialTypes';
import { EN_HINTS as H } from '../ui/strings/enTutorial';
import { HINT_SHOW, HintQueue, type HintId } from './hintRules';

/** How low stamina and a weapon's durability get before their hint, as a share of the maximum. */
const LOW = 0.15;

const SLICE = v.object({ notes: v.array(v.object({ id: v.string(), day: v.number() })) });

/**
 * Field notes (B65, ADR 0070), live: the moments become requests, the queue spaces them out, the one
 * shown goes under the objective line (the feed on phones, where that line doesn't fit), and every
 * note shown is kept for the Journal's Field notes page. The notes are part of the save.
 */
export function installHints(ctx: FeatureContext): void {
  const { sim, hud } = ctx;
  let notes: { id: HintId; day: number }[] = [];
  let queue = new HintQueue();
  let until = 0;

  const publish = () => {
    hud.fieldNotes.value = notes.map((n): FieldNote => ({ id: n.id, day: n.day, ...H.notes[n.id] }));
  };
  persist(sim, {
    key: 'hints',
    schema: SLICE,
    save: () => ({ notes }),
    load(data) {
      notes = data.notes.filter((n): n is { id: HintId; day: number } => n.id in H.notes);
      queue = new HintQueue(notes.map((n) => n.id));
      publish();
    },
  });

  const ask = (id: HintId) => {
    if (ctx.settings.hints) queue.ask(id);
  };
  sim.events.on('survival/need', (e) => {
    if (e.level !== 'ok') ask(e.need === 'food' ? 'hunger' : 'thirst');
  });
  sim.events.on('roster/met', (e) => {
    if (e.zombie === 'brute') ask('brute');
  });
  sim.events.on('scout/hurt', () => ask('scout'));

  ctx.onFrame(() => {
    const now = performance.now() / 1000;
    const vit = hud.vitals.peek(),
      w = hud.weapon.peek();
    if (vit.staminaMax > 0 && vit.stamina / vit.staminaMax < LOW) ask('stamina');
    if (w && w.durabilityMax > 0 && w.durability / w.durabilityMax < LOW) ask('weapon');
    if (until && now >= until) {
      until = 0;
      hud.hint.value = null;
    }
    if (!ctx.settings.hints || hud.menu.peek() !== 'none') return; // waits for the game, not a menu
    const id = queue.next(now);
    if (!id) return;
    const note: FieldNote = { id, day: getClock(sim)?.day() ?? 1, ...H.notes[id] };
    notes.push({ id, day: note.day });
    publish();
    if (hud.layout.peek().sizeClass.startsWith('phone')) hud.pushFeed(`${H.feed}: ${note.text}`, '', now);
    else {
      hud.hint.value = note;
      until = now + HINT_SHOW;
    }
  });
  ctx.debugValue('hints', () => notes.map((n) => n.id).join(',') || '-');
}
