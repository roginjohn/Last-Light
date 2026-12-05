import { query } from 'bitecs';
import type * as THREE from 'three';
import type { SoundId } from '../audio/catalog';
import { calm, layersFor, stepThreat, threatOf, type Threat } from '../audio/director';
import { AudioEngine, type Volumes } from '../audio/engine';
import { createCaptions } from './captions';
import type { Content } from '../content';
import type { Settings } from '../core/settings';
import { getCombat } from '../sim/combat';
import { PlayerState, playerOf, type PlayerHandle } from '../sim/player';
import { weatherToday } from '../sim/radio';
import { getScavenge } from '../sim/scavenge';
import type { Simulation } from '../sim/simulation';
import { getClock } from '../sim/time';
import { peekZombies } from '../sim/zombies';
import type { HudStore } from '../ui/store';

/** Metres Rook covers between footsteps (walking; sprinting takes longer strides). */
const STRIDE = 1.7;
/** Seconds a scavenging or repair sound repeats while held. */
const WORK_EVERY = 0.55;
/** By day the guitar plays this long, then rests this long (seconds). */
const DAY_TUNE = { on: 70, off: 150 };
/** Zombies this close count for groans and the chase. */
const NEAR = 24;

type At = { x: number; z: number };
/** Plays a sound; `caption` names its subtitle when it isn't the sound's own ('' for none). */
type Play = (id: SoundId, at?: At, vol?: number, caption?: string) => void;
const TOOL_SOUND: Record<string, SoundId> = { axe: 'chop', pickaxe: 'mine', crowbar: 'pry', wrench: 'pry', shovel: 'dig' };

/** Where an entity is on the ground. */
const posOf = (sim: Simulation, e: number): At => ({ x: sim.c.Transform.x[e] ?? 0, z: sim.c.Transform.z[e] ?? 0 });

/**
 * The game's sound (B29, ADR 0034): game events and what's on screen, turned into sounds and music.
 * Loads in its own chunk after startup. The audio layer itself knows nothing of the game; this
 * module is the bridge: sim events (hits, deaths, walls, the bell, crates, fishing, farming, Scout),
 * per-frame state (footsteps, swings, dodges, water, scavenging, zombies near), the music director
 * (threat by phase, chasers, health and alarms), ambience by phase and weather, and UI clicks.
 */
export function attachAudio(o: {
  sim: Simulation;
  content: Content;
  hud: HudStore;
  settings: Readonly<Settings>;
  debugValue(key: string, read: () => number | string | boolean): void;
}): (dt: number, camera: THREE.Camera) => void {
  const { sim, content, hud, settings } = o;
  const engine = new AudioEngine(import.meta.env.BASE_URL);
  engine.attach(window, document);
  const rook = playerOf(sim);
  const captions = createCaptions(hud, settings, (id, at) => engine.locate(id, at));
  const play: Play = (id, at, vol, caption) => {
    engine.play(id, at, vol);
    if (caption !== '') captions.say(id, at, caption);
  };
  const rookAt = (): At => (rook ? posOf(sim, rook.eid) : { x: 0, z: 0 });
  const mood = { alarmUntil: 0, big: false, now: 0 };
  const alarm = (seconds = 4, duck = 2.5) => {
    mood.alarmUntil = mood.now + seconds;
    engine.duck(duck);
  };
  routeEvents(sim, engine, play, rookAt, alarm, (b) => (mood.big = b), rook?.eid ?? -1);
  document.addEventListener('click', (e) => void ((e.target as Element | null)?.closest?.('#ui button') && play('ui-click')), true);

  const steps = footsteps(sim, rook, play);
  const moves = moving(sim, rook, play);
  const zombies = zombieVoices(sim, content, rook, play);
  const music = director(sim, content, engine, rook, zombies.chasers, mood);
  let menu = hud.menu.peek();

  o.debugValue('audio.state', () => engine.state());
  o.debugValue('audio.voices', () => engine.voiceCount());
  o.debugValue('audio.played', () => engine.played());
  o.debugValue('audio.loops', () => engine.loopsPlaying());
  o.debugValue('audio.threat', () => Math.round(music.threat().value * 100) / 100);

  return (dt, camera) => {
    mood.now += dt;
    captions.tick(dt);
    engine.setVolumes(volumes(settings), hud.layout.peek().sizeClass !== 'desktop', settings.muteInBackground);
    if (hud.menu.peek() !== menu) {
      menu = hud.menu.peek();
      if (menu !== 'none' && menu !== 'warning') {
        play('ui-open');
        engine.duck(0.6);
      }
    }
    listen(engine, rookAt(), camera);
    if (dt > 0) {
      steps(dt);
      moves(dt);
      zombies.tick(dt);
    }
    music.step(dt);
    engine.tick();
  };
}

const volumes = (s: Readonly<Settings>): Volumes => ({
  master: s.masterVolume,
  music: s.musicVolume,
  sfx: s.sfxVolume,
  ambience: s.ambienceVolume,
  ui: s.uiVolume,
});

/** The listener: Rook, with the camera's right vector on the ground. */
function listen(engine: AudioEngine, r: At, camera: THREE.Camera): void {
  const m = camera.matrixWorld.elements;
  const rx = m[0] ?? 1,
    rz = m[2] ?? 0;
  const len = Math.hypot(rx, rz) || 1;
  engine.setListener(r.x, r.z, rx / len, rz / len);
}

/** Sim events to sounds. */
function routeEvents(
  sim: Simulation,
  engine: AudioEngine,
  play: Play,
  rookAt: () => At,
  alarm: (seconds?: number, duck?: number) => void,
  setBig: (big: boolean) => void,
  rook: number,
): void {
  const ev = sim.events;
  const at = (e: number) => posOf(sim, e);
  // Combat.
  ev.on('combat/hit', (h) => (h.target === rook ? play('hurt') : play('hit', h, h.killed ? 1 : 0.8)));
  ev.on('combat/death', (d) => void (d.target !== rook && play('zombie-death', d)));
  ev.on('ai/attack', (a) => void (a.start && play('zombie-attack', at(a.eid))));
  ev.on('ai/gateTarget', (g) => {
    play('brute-roar', at(g.eid));
    alarm(6, 3);
  });
  ev.on('player/down', () => play('down'));
  // The combat toolkit (B50), from the existing takes: a bowstring's whoosh, a gun's crack, a blast.
  ev.on('arsenal/fired', (f) =>
    f.gun ? play(f.silenced ? 'trap' : 'wall-break', f, f.silenced ? 0.5 : 1, f.silenced ? 'silenced' : 'gun') : play('swing', f, 0.7),
  );
  ev.on('arsenal/empty', () => play('ui-error'));
  ev.on('arsenal/landed', (l) => void (l.kind !== 'blast' && play(l.kind === 'fire' ? 'wall-hit' : 'trap', l, 0.8, '')));
  ev.on('arsenal/blast', (b) => {
    play('wall-break', b, 1, 'blast');
    alarm(3, 2);
  });
  // The base.
  ev.on('base/wallHit', (w) => play('wall-hit', w));
  ev.on('base/wallBroken', (w) => {
    play('wall-break', w);
    alarm();
  });
  ev.on('base/changed', (c) => void ((c.what === 'built' || c.what === 'upgraded') && play('build', rookAt())));
  ev.on('night/bell', () => {
    play('bell');
    engine.duck(2);
  });
  ev.on('night/forecast', (f) => setBig(f.big));
  ev.on('traps/alarm', (t) => {
    play('alarm', t);
    alarm(3, 1.5);
  });
  ev.on('traps/hit', (t) => play('trap', at(t.eid)));
  // The radio, fishing, farming, Scout.
  ev.on('radio/morning', () => play('static'));
  ev.on('radio/landed', (r) => {
    play('crate-land', r);
    engine.duck(3);
  });
  ev.on('fishing/cast', (f) => {
    play('swing');
    play('plop', f);
  });
  ev.on('fishing/bite', () => play('plop', rookAt(), 1, 'bite'));
  ev.on('fishing/caught', () => {
    play('splash', rookAt());
    play('chime');
  });
  ev.on('fishing/snapped', () => play('ui-error'));
  ev.on('farming/planted', () => play('dig'));
  ev.on('farming/watered', () => play('pour'));
  ev.on('farming/filled', () => play('pour'));
  ev.on('farming/harvested', () => play('rummage'));
  ev.on('scout/bark', (b) => play('bark', b));
  ev.on('scout/warn', () => play('growl', rookAt()));
  ev.on('scout/hurt', () => play('whine', rookAt()));
  // Rewards and refusals; the dawn.
  ev.on('craft/done', () => play('chime'));
  ev.on('progress/level', () => play('chime'));
  ev.on('scavenge/looted', () => play('rummage'));
  ev.on('build/refused', () => play('ui-error'));
  ev.on('craft/refused', () => play('ui-error'));
  ev.on('time/phase', (p) => void (p.phase === 'dawn' && engine.once('mus-dawn', 0.8)));
}

/** Footsteps by distance walked (crouching is silent), wet in shallow water; splashes going in and swimming. */
function footsteps(sim: Simulation, rook: PlayerHandle | undefined, play: Play) {
  let walked = 0,
    band = 0,
    stroke = 0,
    last: At | null = null;
  const stepDue = (moved: number, sprinting: boolean) => {
    walked += moved;
    if (walked < (sprinting ? STRIDE * 1.5 : STRIDE)) return false;
    walked = 0;
    return true;
  };
  return (dt: number) => {
    if (!rook) return;
    const e = rook.eid;
    const p = posOf(sim, e);
    const moved = last ? Math.hypot(p.x - last.x, p.z - last.z) : 0;
    last = p;
    const s = rook.Player.state[e];
    const w = rook.Player.water[e] ?? 0;
    if (w > band) play('splash', p);
    band = w;
    if (w === 2) {
      stroke += dt;
      if (moved > 0.01 && stroke > 1.1) [stroke] = [0, play('splash', p, 0.5)];
      return;
    }
    const quiet = moved > 1 || s === PlayerState.Crouch || s === PlayerState.CrouchWalk; // teleports, crouching
    const sprint = s === PlayerState.Sprint;
    if (!quiet && stepDue(moved, sprint)) play(w === 1 ? 'step-wet' : 'step-soft', p, sprint ? 1 : 0.8);
  };
}

/** Swings and dodges, and the work under a held E: scavenging (by the tool it takes) and repairs. */
function moving(sim: Simulation, rook: PlayerHandle | undefined, play: Play) {
  let swing = -1,
    state = -1,
    workT = 0;
  const workSound = (): SoundId | null => {
    const sc = getScavenge(sim);
    if (!sc || sc.progress() === 0) return 'repair';
    const site = sc.sites[sc.target()];
    if (!site) return null;
    return site.kind.verb === 'Dig' ? 'dig' : (TOOL_SOUND[site.kind.tool ?? ''] ?? 'rummage');
  };
  return (dt: number) => {
    if (!rook) return;
    const e = rook.eid;
    const at = posOf(sim, e);
    const id = rook.Attack.swingId[e] ?? 0;
    if (swing >= 0 && id !== swing) play('swing', at);
    swing = id;
    const s = rook.Player.state[e] ?? 0;
    if (s === PlayerState.Dodge && state !== PlayerState.Dodge) play('dodge', at);
    state = s;
    workT = s === PlayerState.Repair ? workT + dt : 0;
    if (workT < WORK_EVERY) return;
    workT = 0;
    const sound = workSound();
    if (sound) play(sound, at, sound === 'repair' ? 0.7 : 1);
  };
}

/** Zombie groans now and then from the ones near Rook, an alert growl when one notices him, and the chase count. */
function zombieVoices(sim: Simulation, content: Content, rook: PlayerHandle | undefined, play: Play) {
  const combat = getCombat(sim, content);
  const aware = new Map<number, number>();
  let groanIn = 2,
    chasing = 0,
    near: number[] = [];
  /** The live zombies near Rook; growls for those that just noticed him; how many are chasing. */
  const scan = (r: At) => {
    const zs = peekZombies(sim);
    near = [];
    chasing = 0;
    if (!zs) return;
    for (const e of query(sim.world, [zs.Zombie])) {
      const p = posOf(sim, e);
      if (combat.isDead(e) || Math.hypot(p.x - r.x, p.z - r.z) > NEAR) continue;
      near.push(e);
      const a = zs.brain.awareness(e);
      if (a === 2) chasing++;
      if (a === 2 && (aware.get(e) ?? 0) < 2) play('zombie-alert', p);
      aware.set(e, a);
    }
    if (aware.size > 400) aware.clear();
  };
  return {
    chasers: () => chasing,
    tick(dt: number) {
      if (!rook) return;
      scan(posOf(sim, rook.eid));
      groanIn -= dt * Math.min(4, Math.max(1, near.length / 3));
      if (groanIn > 0 || near.length === 0) return;
      groanIn = 2 + Math.random() * 3;
      play('zombie-idle', posOf(sim, near[Math.floor(Math.random() * near.length)] ?? 0));
    },
  };
}

/** Music by phase and threat, and ambience by phase, weather and the water close by. */
function director(
  sim: Simulation,
  content: Content,
  engine: AudioEngine,
  rook: PlayerHandle | undefined,
  chasers: () => number,
  mood: { alarmUntil: number; big: boolean; now: number },
) {
  const combat = getCombat(sim, content);
  let threat: Threat = calm(),
    dayClock = 0;
  const health = () => (rook ? (combat.Health.hp[rook.eid] ?? 0) / Math.max(1, combat.Health.max[rook.eid] ?? 1) : 1);
  return {
    threat: () => threat,
    step(dt: number) {
      const clock = getClock(sim);
      if (!clock) return; // test scenes without the day/night clock: effects only
      const phase = clock.phase();
      const target = threatOf({ phase, chasers: chasers(), health: health(), alarm: mood.now < mood.alarmUntil, big: mood.big });
      threat = stepThreat(threat, target, dt);
      dayClock = phase === 'day' ? dayClock + dt : 0;
      const l = layersFor(phase, threat, dayClock % (DAY_TUNE.on + DAY_TUNE.off) < DAY_TUNE.on);
      engine.loop('mus-day', l.day, 4);
      engine.loop('mus-night', l.night, 4);
      engine.loop('mus-drums', l.drums, 1.5);
      engine.loop('mus-tension', l.tension, 2);
      const rain = !!weatherToday(sim)?.rain;
      const dark = phase === 'night' || phase === 'dusk';
      engine.loop('amb-day', !dark && !rain ? 0.7 : 0, 6);
      engine.loop('amb-night', dark && !rain ? 0.6 : 0, 6);
      engine.loop('amb-rain', rain ? 0.8 : 0, 4);
      engine.loop('amb-wind', 0.35, 6);
      engine.loop('amb-water', rook && nearWater(sim, posOf(sim, rook.eid)) ? 0.6 : 0, 2);
    },
  };
}

/** Water close by: the lake or river within about 11 m. */
function nearWater(sim: Simulation, r: At): boolean {
  const w = sim.water;
  if (!w) return false;
  for (let a = 0; a < 8; a++)
    for (const d of [3, 7, 11]) if (w.depth(r.x + Math.sin(a * 0.785) * d, r.z + Math.cos(a * 0.785) * d) > 0.3) return true;
  return false;
}
