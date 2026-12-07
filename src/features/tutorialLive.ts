import * as v from 'valibot';
import type { FeatureContext } from '../app/featureModule';
import { getBase } from '../sim/base';
import { getExplore } from '../sim/explore';
import { getInventory } from '../sim/inventory';
import { getScout } from '../sim/scout';
import { playerOf } from '../sim/player';
import { persist } from '../sim/persist';
import { getClock } from '../sim/time';
import { EN_TUTORIAL as T } from '../ui/strings/enTutorial';
import { marksOf, MOVE_DISTANCE, partsOf, stepNumber, stepOf, type Mark, type Step } from './tutorialSteps';

/** The account remembers a finished or skipped tutorial, so a new game doesn't start it again (Help replays it). */
const TUTORIAL_KEY = 'last-light:tutorial';
/** A new game's gate starts at this share of its HP: Day 1 asks for it whole before dusk. */
const GATE_START = 0.5;
/** Where the lone walker of the fight step stands: on the driveway, outside the gate (B64's lot). */
const WALKER_AT = { x: 18.5, z: -1 };
/** A waypoint this close to the mast counts as set on it, metres. */
const MAST_REACH = 30;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** B59's slice, plus the day the tutorial started (B65: Help can replay it on a later day). */
const SLICE = v.object({ seen: v.array(v.string()), skipped: v.boolean(), base: v.optional(v.number()) });

/**
 * Tutorial 2.0 (B65, ADR 0070), live: game events become marks, the marks and the day give the step,
 * the HUD's coach card shows it and the objective line says the goal. Its progress is a save slice,
 * so a reload mid-tutorial carries on (a B59 save's marks are renamed onto the new steps).
 */
export function installTutorial(ctx: FeatureContext): void {
  const { sim, hud, content } = ctx;
  const seen = new Set<Mark>();
  let skipped = storage()?.getItem(TUTORIAL_KEY) === 'done';
  let loaded = false;
  let base = 1;
  let start: { x: number; z: number } | null = null;
  let first = true;
  let walker = false;
  let water = -1;
  const rook = playerOf(sim);
  const startWeapon = content.balance.player.startWeapon;
  const mast = content.maps.get(content.balance.world.map).landmarks.find((l) => l.kind === 'mast');

  persist(sim, {
    key: 'tutorial',
    schema: SLICE,
    save: () => ({ seen: [...seen], skipped, base }),
    load(data) {
      loaded = true;
      seen.clear();
      for (const m of marksOf(data.seen)) seen.add(m);
      skipped = data.skipped;
      base = data.base ?? 1;
    },
  });

  const day = () => (getClock(sim)?.day() ?? 1) - base + 1;
  const finish = (why: 'done' | 'skipped') => {
    try {
      storage()?.setItem(TUTORIAL_KEY, 'done');
    } catch {
      /* private mode: it shows again next new game */
    }
    hud.pushFeed(why === 'done' ? T.complete : T.skippedFeed, why === 'done' ? T.completeAccent : '', performance.now() / 1000);
  };
  const mark = (m: Mark) => {
    if (skipped || seen.has(m)) return;
    seen.add(m);
    if (stepOf(seen, day(), false) === 'done') {
      skipped = true;
      finish('done');
    }
  };

  sim.events.on('scavenge/looted', () => mark('searched'));
  sim.events.on('craft/done', (e) => {
    if (e.item === 'bandage') mark('crafted');
  });
  sim.events.on('survival/used', ({ item }) => {
    const use = content.items.has(item) ? content.items.get(item).use : undefined;
    if (use?.food) mark('ate');
    if (use?.water) mark(day() >= 2 ? 'sipped' : 'drank');
  });
  sim.events.on('combat/death', (e) => {
    if (rook && e.attacker === rook.eid && e.target !== rook.eid) mark('fought');
  });
  sim.events.on('scout/command', ({ command }) => {
    if (command === 'follow' || command === 'stay' || command === 'guard') mark(command);
  });
  sim.events.on('time/phase', (e) => {
    if (day() > 1) return;
    if (e.phase === 'dusk' || e.phase === 'night') mark('dusk');
    if (e.phase === 'dawn' && seen.has('dusk')) mark('dawn');
  });

  const gate = (): number => {
    const b = getBase(sim);
    if (!b) return -1;
    for (let i = 0; i < b.walls.gate.length; i++) if (b.walls.gate[i] && b.walls.exists[i]) return i;
    return -1;
  };
  const gateWhole = (): boolean => {
    const b = getBase(sim),
      g = gate();
    return !b || g < 0 || (b.walls.active[g] === 1 && (b.walls.hp[g] ?? 0) >= (b.walls.max[g] ?? 0));
  };

  /** Day 1's lone walker, once the fight step comes up by day (or the step is done for him with zombies off). */
  const fight = () => {
    if (walker || !rook) return;
    walker = true;
    if (!ctx.featureOn('zombies')) return mark('fought');
    const T0 = sim.c.Transform;
    const x = T0.x[rook.eid] ?? 0,
      z = T0.z[rook.eid] ?? 0;
    sim.commands.push('roster/debugSpawn', { zombie: 'walker', dx: WALKER_AT.x - x, dz: WALKER_AT.z - z });
    hud.pushFeed(T.walker, '', performance.now() / 1000);
  };

  /** Each frame: the marks no event gives (walked, a weapon in hand, the gate whole, more water, the waypoint). */
  const poll = (step: Step) => {
    const at = ctx.cameraFocus();
    if (at && !seen.has('moved')) {
      start ??= { x: at.x, z: at.z }; // a copy: the focus is one object, moved in place
      if (Math.hypot(at.x - start.x, at.z - start.z) >= MOVE_DISTANCE) mark('moved');
    }
    const held = hud.weapon.peek()?.item;
    if (held && held !== startWeapon) mark('equipped');
    if (step === 'gate' && gateWhole()) mark('gate');
    if (step === 'fight' && getClock(sim)?.phase() === 'day') fight();
    const bottles = getInventory(sim)?.backpack.count('water-bottle') ?? 0;
    if (water >= 0 && bottles > water && day() >= 2) mark('refilled');
    water = bottles;
    const w = getExplore(sim)?.waypoint();
    if (step === 'mast' && w && mast && Math.hypot(w.x - mast.x, w.z - mast.z) <= MAST_REACH) mark('mast');
  };

  hud.actions.tutorial = {
    skip() {
      if (skipped) return;
      skipped = true;
      finish('skipped');
    },
    replay() {
      skipped = false;
      seen.clear();
      walker = false;
      base = getClock(sim)?.day() ?? 1;
      const at = ctx.cameraFocus();
      start = at && { x: at.x, z: at.z };
      try {
        storage()?.removeItem(TUTORIAL_KEY);
      } catch {
        /* nothing kept */
      }
    },
  };

  ctx.onFrame(() => {
    const clock = getClock(sim);
    if (first) {
      first = false;
      // A game saved before the tutorial existed, past its first day: nothing to teach.
      if (!loaded && !skipped && (clock?.day() ?? 1) > 1) skipped = true;
      // A new game: the gate has taken a beating (Day 1's last teach step mends it).
      const b = getBase(sim),
        g = gate();
      if (!loaded && !skipped && b && g >= 0) b.damage(g, (b.walls.max[g] ?? 0) * (1 - GATE_START));
    }
    const now = stepOf(seen, day(), skipped);
    if (now !== 'done') poll(now);
    const step = stepOf(seen, day(), skipped);
    // The tutorial ran out (Day 4 came) without the last step: done all the same.
    if (step === 'done' && !skipped) {
      skipped = true;
      finish('done');
    }
    const n = stepNumber(step),
      p = partsOf(step, seen);
    const found = getScout(sim)?.found() ?? false;
    hud.set(hud.tutorial, {
      step,
      day: Math.max(1, Math.min(3, day())),
      number: n.number,
      of: n.of,
      parts: p.parts,
      partsOf: p.of,
      dark: clock?.phase() === 'night',
      found,
    });
    hud.set(hud.objective, step === 'done' ? null : objective(step, found, n, p));
  });

  ctx.debugValue('tutorial.step', () => stepOf(seen, day(), skipped));
}

/** The objective line for a step: its goal, then how far along ("2 of 7", or the step's parts). */
function objective(
  step: Exclude<Step, 'done'>,
  found: boolean,
  n: { number: number; of: number },
  p: { parts: number; of: number },
): { text: string; progress: string } {
  const text = step === 'scout' && found ? T.goals.scoutFound : T.goals[step];
  const progress = p.of > 1 ? T.parts(p.parts, p.of) : n.number ? T.step(n.number, n.of) : '';
  return { text, progress };
}
