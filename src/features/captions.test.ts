import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/settings';
import type { Caption, HudStore } from '../ui/store';
import { createCaptions } from './captions';

const setup = (subtitles = true, spot: { gain: number; pan: number } | null = { gain: 1, pan: 0 }) => {
  const hud = { captions: signal<readonly Caption[]>([]) } as unknown as HudStore;
  const settings = { ...DEFAULT_SETTINGS, subtitles };
  return { hud, settings, c: createCaptions(hud, settings, () => spot) };
};

describe('subtitles for sound cues (B56)', () => {
  it('captions a sound worth knowing about, with its side', () => {
    const { hud, c } = setup(true, { gain: 0.5, pan: -0.8 });
    c.say('zombie-alert', { x: 1, z: 1 });
    expect(hud.captions.value).toMatchObject([{ text: 'Zombie snarls: it saw you', side: -1 }]);
  });
  it('nothing with Subtitles off, for sounds without a caption, or too far away to hear', () => {
    const off = setup(false);
    off.c.say('bell', undefined);
    expect(off.hud.captions.value).toEqual([]);
    const quiet = setup(true, { gain: 0.001, pan: 0 });
    quiet.c.say('zombie-idle', { x: 50, z: 0 });
    quiet.c.say('step-soft', undefined);
    expect(quiet.hud.captions.value).toEqual([]);
  });
  it('an event can name its own caption (a gunshot plays the wall-break sound)', () => {
    const { hud, c } = setup(true, null);
    c.say('wall-break', undefined, 'gun');
    expect(hud.captions.value.map((x) => x.text)).toEqual(['Gunshot']);
  });
  it('the same line refreshes instead of stacking; at most three; they go after a few seconds', () => {
    const { hud, settings, c } = setup();
    for (const id of ['bell', 'bark', 'bell', 'growl', 'whine'] as const) c.say(id, undefined);
    expect(hud.captions.value.map((x) => x.text)).toEqual(['Bell rings', 'Scout growls: danger', 'Scout whines: hurt']);
    c.tick(2);
    expect(hud.captions.value).toHaveLength(3);
    c.tick(1.5);
    expect(hud.captions.value).toEqual([]);
    c.say('bell', undefined);
    settings.subtitles = false;
    c.tick(0.1);
    expect(hud.captions.value).toEqual([]);
  });
});
