import { LOOP_FILES, SFX_FILES, SOUNDS, type Bus, type LoopId, type SoundId } from './catalog';
import { admit, dbToGain, place, sliderGain, type Voice } from './mix';

/** Seconds of crossfade between a loop's repeats (its files fade in and out over this). */
const XFADE = 0.5;
/** Voices playing at once, at most. */
const TOTAL_VOICES = 24;
/** Phones play a little louder (GAME_PLAN §18: about −18 LUFS on phones, −24 on desktops); the limiter catches peaks. */
const PHONE_LIFT_DB = 6;

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
  ambience: number;
  ui: number;
}

interface LoopState {
  url: string;
  gain: GainNode;
  buffer: AudioBuffer | null;
  loading: boolean;
  target: number;
  /** When the next repeat starts (context time), and the sources still playing. */
  nextAt: number;
  sources: { src: AudioBufferSourceNode; endAt: number }[];
  silentSince: number;
}

interface PlayingVoice extends Voice {
  src: AudioBufferSourceNode;
}

/**
 * The game's audio (B29, ADR 0034), on plain Web Audio: five groups (music, effects, ambience, UI
 * under a master with a limiter), effects with takes, pitch spread and voice limits, placed for a
 * listener at Rook; looping ambience and music crossfading their repeats, loaded when first wanted
 * and let go when silent. It starts on the first tap or key (browsers' rule) and can pause in the
 * background. The iPhone's silent switch is respected (an "ambient" audio session).
 */
export class AudioEngine {
  readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly buses: Record<Bus, GainNode>;
  private readonly duckNode: GainNode;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly ready = new Map<string, AudioBuffer>();
  private readonly loops = new Map<LoopId, LoopState>();
  private readonly lastTake = new Map<SoundId, number>();
  private voices: PlayingVoice[] = [];
  private listener = { x: 0, z: 0, rx: 1, rz: 0 };
  private count = 0;
  private unlocked = false;
  private background = false;
  private quietInBackground = true;

  constructor(private readonly base: string) {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'ambient'; // the silent switch silences the game (iOS 17+)
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    limiter.connect(this.ctx.destination);
    this.master = this.ctx.createGain();
    this.master.connect(limiter);
    this.duckNode = this.ctx.createGain();
    this.duckNode.connect(this.master);
    const bus = (to: AudioNode) => {
      const g = this.ctx.createGain();
      g.connect(to);
      return g;
    };
    this.buses = { music: bus(this.duckNode), sfx: bus(this.master), ambience: bus(this.master), ui: bus(this.master) };
  }

  /** Starts the sound on the first tap or key, and pauses it while the page is hidden (if set to). */
  attach(target: Window, doc: Document): void {
    const unlock = () => {
      if (this.ctx.state !== 'running' && !this.background) void this.ctx.resume();
      if (!this.unlocked) [this.unlocked] = [true, this.preload()];
    };
    for (const type of ['pointerdown', 'keydown', 'touchend']) target.addEventListener(type, unlock, { capture: true, passive: true });
    doc.addEventListener('visibilitychange', () => {
      this.background = doc.visibilityState === 'hidden';
      if (this.background && this.quietInBackground) void this.ctx.suspend();
      else if (!this.background && this.unlocked) void this.ctx.resume();
    });
  }

  setVolumes(v: Volumes, phone: boolean, quietInBackground: boolean): void {
    this.quietInBackground = quietInBackground;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(sliderGain(v.master) * (phone ? dbToGain(PHONE_LIFT_DB) : 1), t, 0.05);
    for (const k of ['music', 'sfx', 'ambience', 'ui'] as const) this.buses[k].gain.setTargetAtTime(sliderGain(v[k]), t, 0.05);
  }

  /** Where Rook is, and the camera's right vector on the ground (left and right for panning). */
  setListener(x: number, z: number, rx: number, rz: number): void {
    this.listener = { x, z, rx, rz };
  }

  /** Where a sound at (x, z) is for the listener: how loud (0..1) and its pan; null for sounds at Rook. Used for captions too (B56). */
  locate(id: SoundId, at?: { x: number; z: number }): { gain: number; pan: number } | null {
    const range = SOUNDS[id].range;
    const l = this.listener;
    return at && range > 0 ? place(at.x, at.z, l.x, l.z, l.rx, l.rz, range) : null;
  }

  /** Plays an effect (one of its takes, never the same twice running), at (x, z) or at Rook. */
  play(id: SoundId, at?: { x: number; z: number }, volume = 1): void {
    if (this.ctx.state !== 'running') return;
    const def = SOUNDS[id];
    const takes = SFX_FILES[id];
    const spot = this.locate(id, at);
    const gain = (spot ? spot.gain : 1) * volume;
    if (gain < 0.01 || takes.length === 0) return;
    const take = this.pickTake(id, takes.length);
    const buffer = this.ready.get(takes[take] ?? '');
    if (!buffer) return void this.load(takes[take] ?? ''); // not decoded yet: next time
    const now = this.ctx.currentTime;
    if (!this.makeRoom(id, gain, def.max, now)) return;
    this.lastTake.set(id, take);
    const src = this.voice(buffer, def.vol * gain, spot?.pan ?? 0, def.bus);
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * def.pitch;
    src.start();
    this.voices.push({ id, at: now, gain, src });
    this.count++;
  }

  /** Room for one more voice of `id` (stopping the quietest if it's full and this one is louder), or false. */
  private makeRoom(id: SoundId, gain: number, perId: number, now: number): boolean {
    this.voices = this.voices.filter((v) => v.at + (v.src.buffer?.duration ?? 0) > now);
    const stop = admit(this.voices, id, gain, perId, TOTAL_VOICES);
    if (stop === null) return false;
    if (stop >= 0) {
      this.voices[stop]?.src.stop();
      this.voices.splice(stop, 1);
    }
    return true;
  }

  /** A random take, never the one played last. */
  private pickTake(id: SoundId, n: number): number {
    let take = Math.floor(Math.random() * n);
    if (n > 1 && take === this.lastTake.get(id)) take = (take + 1) % n;
    return take;
  }

  /** A buffer source through its gain (and a panner off-centre) into a group. */
  private voice(buffer: AudioBuffer, gain: number, pan: number, bus: Bus): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    let out: AudioNode = g;
    if (Math.abs(pan) > 0.02) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    out.connect(this.buses[bus]);
    return src;
  }

  /** A loop's target volume 0..1 (ambience or music); it fades there over `fade` seconds. 0 lets it stop and unload. */
  loop(id: LoopId, target: number, fade = 2): void {
    let l = this.loops.get(id);
    if (!l) {
      if (target <= 0) return;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.buses[id.startsWith('mus-') ? 'music' : 'ambience']);
      l = { url: LOOP_FILES[id], gain, buffer: null, loading: false, target: 0, nextAt: 0, sources: [], silentSince: -1 };
      this.loops.set(id, l);
    }
    if (Math.abs(l.target - target) < 1e-3) return;
    l.target = target;
    l.gain.gain.setTargetAtTime(target, this.ctx.currentTime, Math.max(0.05, fade / 3));
  }

  /** Plays a loop's file once (a sting: dawn), on its group. */
  once(id: LoopId, volume = 1): void {
    if (this.ctx.state !== 'running') return;
    const url = LOOP_FILES[id];
    const buffer = this.ready.get(url);
    if (!buffer) return void this.load(url);
    this.voice(buffer, volume, 0, id.startsWith('mus-') ? 'music' : 'ambience').start();
  }

  /** Music dips about 6 dB for a moment (the bell, a breach, a roar), or while `hold` (menus). */
  duck(seconds: number): void {
    const t = this.ctx.currentTime;
    const d = this.duckNode.gain;
    d.cancelScheduledValues(t);
    d.setTargetAtTime(0.5, t, 0.05);
    d.setTargetAtTime(1, t + seconds, 0.6);
  }

  /** Each frame: keeps loops repeating (crossfaded), and lets silent ones go. */
  tick(): void {
    const now = this.ctx.currentTime;
    for (const [id, l] of this.loops) {
      if (l.target > 0 && !l.buffer && !l.loading) {
        l.loading = true;
        void this.load(l.url).then((b) => (l.buffer = b));
      }
      if (!l.buffer || this.ctx.state !== 'running') continue;
      if (l.target <= 0) {
        if (l.silentSince < 0) l.silentSince = now;
        if (now - l.silentSince > 4) this.release(id, l);
        continue;
      }
      l.silentSince = -1;
      if (now >= l.nextAt - XFADE - 0.1) {
        const at = Math.max(now, l.nextAt - XFADE);
        const src = this.ctx.createBufferSource();
        src.buffer = l.buffer;
        src.connect(l.gain);
        src.start(at);
        l.sources = [...l.sources.filter((s) => s.endAt > now), { src, endAt: at + l.buffer.duration }];
        l.nextAt = at + l.buffer.duration;
      }
    }
  }

  private release(id: LoopId, l: LoopState): void {
    for (const s of l.sources) s.src.stop();
    l.gain.disconnect();
    this.loops.delete(id);
    this.ready.delete(l.url); // music and ambience are big when decoded: let them go
    this.buffers.delete(l.url);
  }

  /** Decodes every effect once sound is unlocked (they're small); loops load when first wanted. */
  private preload(): void {
    for (const takes of Object.values(SFX_FILES)) for (const url of takes) void this.load(url);
  }

  /**
   * Loads and decodes a file, one at a time: decoding is heavy, and a burst of it (every effect at
   * the first tap, a minute of music) would stall frames on a weak phone. Effects go ahead of loops.
   */
  private load(url: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(url);
    if (!p) {
      p = new Promise<AudioBuffer | null>((done) => {
        const job = () =>
          fetch(this.base + url)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
            .then((b) => this.ctx.decodeAudioData(b))
            .then((b) => (this.ready.set(url, b), b))
            .catch(() => null)
            .then(done);
        if (url.includes('/mus-') || url.includes('/amb-')) this.queue.push(job);
        else this.queue.unshift(job);
        this.pump();
      });
      this.buffers.set(url, p);
    }
    return p;
  }

  private readonly queue: (() => Promise<void>)[] = [];
  private busy = false;
  /** Runs the next queued load, with a short breather between them. */
  private pump(): void {
    if (this.busy) return;
    const job = this.queue.shift();
    if (!job) return;
    this.busy = true;
    void job().then(() =>
      setTimeout(() => {
        this.busy = false;
        this.pump();
      }, 30),
    );
  }

  state(): string {
    return this.ctx.state;
  }
  voiceCount(): number {
    return this.voices.filter((v) => v.at + (v.src.buffer?.duration ?? 0) > this.ctx.currentTime).length;
  }
  played(): number {
    return this.count;
  }
  loopsPlaying(): string {
    return [...this.loops]
      .filter(([, l]) => l.target > 0)
      .map(([id]) => id)
      .join(',');
  }
}
