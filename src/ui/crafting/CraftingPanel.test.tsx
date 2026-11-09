// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it } from 'vitest';
import { CraftingPanel } from './CraftingPanel';
import type { CraftActions, CraftView, RecipeView } from './types';

const recipe = (over: Partial<RecipeView>): RecipeView => ({
  id: 'bandage',
  name: 'Bandage',
  group: 'Medical',
  station: 'hand',
  stationName: 'By hand',
  time: 3,
  output: { item: 'bandage', name: 'Bandage', category: 'medical', count: 1, description: 'Stops bleeding.' },
  parts: [{ item: 'cloth', name: 'Cloth', category: 'material', need: 2, have: 3 }],
  reason: null,
  missing: null,
  stats: [],
  progress: 0,
  holding: false,
  ...over,
});

const VIEW: CraftView = {
  chips: [
    { id: 'hand', name: 'By hand', ok: true },
    { id: 'sawhorse', name: 'Sawhorse', ok: false },
  ],
  recipes: [
    recipe({}),
    recipe({
      id: 'planks',
      name: 'Planks',
      station: 'sawhorse',
      stationName: 'Sawhorse',
      group: 'Material',
      output: { item: 'planks', name: 'Planks', category: 'material', count: 3, description: '' },
      parts: [{ item: 'logs', name: 'Logs', category: 'material', need: 1, have: 0 }],
      reason: 'Missing parts',
      missing: 'logs',
    }),
  ],
  jobs: [{ station: 'sawhorse', stationName: 'Sawhorse', index: 0, name: 'Planks ×3', progress: 0.5, working: true, blocked: false }],
  tech: [
    { id: 'basic', name: 'Basic tools', description: '', known: true, reason: null, cost: [], unlocks: ['Sawhorse'] },
    { id: 'bench', name: 'Workbench I', description: '', known: false, reason: null, cost: [], unlocks: [] },
  ],
  atHome: true,
};

function setup(phone = false) {
  const calls: string[] = [];
  const a: CraftActions = {
    hold: (r) => calls.push(`hold ${r}`),
    queue: (r) => calls.push(`queue ${r}`),
    cancel: (s, i) => calls.push(`cancel ${s} ${i}`),
    learn: (t) => calls.push(`learn ${t}`),
    track: (i) => calls.push(`track ${i}`),
  };
  const host = document.createElement('div');
  document.body.appendChild(host);
  act(() => render(<CraftingPanel v={VIEW} a={a} phone={phone} />, host));
  const button = (name: RegExp) =>
    [...host.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') ?? b.textContent ?? ''));
  return { host, calls, button };
}

describe('Crafting tab (B18)', () => {
  it('holding the craft button holds the recipe; letting go releases it', () => {
    const { calls, button } = setup();
    const hold = button(/^Hold to craft · 3 s: Bandage/);
    expect(hold).toBeDefined();
    act(() => void hold?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })));
    act(() => void hold?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
    act(() => void hold?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    act(() => void hold?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true })));
    expect(calls).toEqual(['hold bandage', 'hold null', 'hold bandage', 'hold null']);
  });

  it('a station recipe queues; missing parts show in red with Track; chips filter the list', () => {
    const { host, calls, button } = setup();
    act(() => button(/^Planks ×3/)?.click());
    expect(host.querySelector('.ll-craft-part.short')?.textContent).toContain('0 / 1');
    const queue = button(/^Add to queue · 3 s/);
    expect(queue?.disabled).toBe(true);
    act(() => button(/^Track logs on map/)?.click());
    expect(calls).toContain('track logs');
    act(() => button(/Sawhorse$/)?.click()); // the chip
    expect(host.querySelectorAll('.ll-craft-row')).toHaveLength(1);
  });

  it('stations working can be cancelled; tech can be learned (phone panes)', () => {
    const { calls, button } = setup(true);
    act(() => button(/^Working · 1/)?.click());
    act(() => button(/^Cancel Planks ×3/)?.click());
    act(() => button(/^Tech$/)?.click());
    act(() => button(/^Learn$/)?.click());
    expect(calls).toEqual(['cancel sawhorse 0', 'learn bench']);
  });
});
