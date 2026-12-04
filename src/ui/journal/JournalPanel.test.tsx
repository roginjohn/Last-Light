// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it } from 'vitest';
import { JournalPanel } from './JournalPanel';
import type { ChallengeCard, JournalView } from './types';

const ch = (over: Partial<ChallengeCard>): ChallengeCard => ({
  id: 'd-search',
  text: 'Search 15 containers',
  track: 'search',
  progress: 4,
  target: 15,
  done: false,
  reward: 'Rust bandana',
  ...over,
});

const VIEW: JournalView = {
  title: 'Journal · 2 / 40',
  groups: [
    {
      heading: 'Notes · 2 / 12',
      rows: [
        {
          id: 'hale-family',
          name: 'The Hale family',
          count: '2 / 5',
          locked: false,
          done: false,
          entries: [
            { id: 'hale-1', title: 'Fridge note', text: 'Gone to the clinic.', by: 'Mara Hale', day: 'Day 2', found: true, clue: '' },
            {
              id: 'hale-2',
              title: 'Torn map',
              text: 'Under the well cover.',
              by: '',
              day: 'Day 3',
              found: true,
              clue: 'Clue added to the map: “By the old well”.',
            },
            { id: 'hale-3', title: 'Diary page', text: '', by: '', day: '', found: false, clue: '' },
          ],
          note: 'Finishing the set gives 150 XP and a decor piece for home (Hale photo frame).',
        },
      ],
    },
    {
      heading: 'Rook’s own',
      rows: [
        { id: 'logbook', name: 'Lineman logbook', count: 'auto', locked: false, done: false, entries: [], note: 'Nothing written yet.' },
      ],
    },
    {
      heading: 'Locked',
      rows: [{ id: 'quarantine-order', name: 'Quarantine order', count: '?', locked: true, done: false, entries: [], note: '' }],
    },
  ],
  challenges: {
    resets: 'Resets in 3 h 12 m · rewards are cosmetic only',
    weekResets: 'Resets in 2 d 3 h · rewards are cosmetic only',
    daily: [ch({}), ch({ id: 'd-fish', text: 'Catch 3 fish', track: 'fish', progress: 3, target: 3, done: true })],
    weekly: [ch({ id: 'w-nights', text: 'Survive 5 nights', track: 'night', progress: 1, target: 5 })],
    looks: [
      { id: 'rust-bandana', name: 'Rust bandana', slot: 'rook', shape: 'bandana', color: '#8a3b22', owned: true, worn: false },
      { id: 'hi-vis-cap', name: 'Hi-vis cap', slot: 'rook', shape: 'cap', color: '#e5d23a', owned: true, worn: true },
      { id: 'harbor-teal', name: 'Harbor teal', slot: 'paint', shape: 'paint', color: '#2b6f6a', owned: true, worn: false },
      { id: 'scout-bandana', name: 'Scout’s bandana', slot: 'scout', shape: 'bandana', color: '#b33', owned: false, worn: false },
    ],
  },
};

function setup(view: JournalView = VIEW) {
  const calls: string[] = [];
  const root = document.createElement('div');
  act(() => render(<JournalPanel v={view} a={{ wear: (s, id) => calls.push(`wear ${s} ${id}`) }} />, root));
  const click = (sel: string) => act(() => root.querySelector<HTMLElement>(sel)!.click());
  const tab = (name: string) =>
    act(() => [...root.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === name)!.click());
  return { root, calls, click, tab };
}

describe('JournalPanel (B53, mockup 22)', () => {
  it('lists sets by kind, then Rook’s own, then locked; opens the first set with a find', () => {
    const { root } = setup();
    const heads = [...root.querySelectorAll('.ll-jr-list h3')].map((h) => h.textContent);
    expect(heads).toEqual(['Notes · 2 / 12', 'Rook’s own', 'Locked']);
    expect(root.querySelector('[data-row="hale-family"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelectorAll('[data-entry]')).toHaveLength(2);
    expect(root.querySelector('[data-entry="hale-2"] .ll-jr-clue')?.textContent).toContain('By the old well');
    expect(root.querySelector('.ll-jr-gap')?.textContent).toContain('Diary page');
    expect(root.textContent).toContain('150 XP');
  });

  it('a locked set’s page says to search further; the logbook says when it is empty', () => {
    const { root, click } = setup();
    click('[data-row="quarantine-order"]');
    expect(root.querySelector('.ll-jr-page')?.textContent).toContain('Search further afield');
    click('[data-row="logbook"]');
    expect(root.querySelector('.ll-jr-page')?.textContent).toContain('Nothing written yet');
  });

  it('daily challenges with progress bars and this week’s below; a done one shows claimed', () => {
    const { root, tab } = setup();
    expect(root.querySelector('.ll-ch-reset')?.textContent).toContain('3 h 12 m');
    expect(root.querySelectorAll('[data-challenge]')).toHaveLength(3);
    expect(root.querySelector('[data-challenge="d-search"] [role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('4');
    expect(root.querySelector('[data-challenge="d-fish"]')?.textContent).toContain('claimed');
    tab('Weekly');
    expect(root.querySelectorAll('[data-challenge]')).toHaveLength(1);
    expect(root.querySelector('.ll-ch-reset')?.textContent).toContain('2 d 3 h');
  });

  it('Rewards: owned looks can be worn or taken off; paints point at the garage; locked ones say how', () => {
    const { root, calls, tab, click } = setup();
    tab('Rewards');
    click('[data-look="rust-bandana"] button');
    click('[data-look="hi-vis-cap"] button');
    expect(calls).toEqual(['wear rook rust-bandana', 'wear rook null']);
    expect(root.querySelector('[data-look="harbor-teal"] button')).toBeNull();
    expect(root.querySelector('[data-look="harbor-teal"]')?.textContent).toContain('Garage');
    expect(root.querySelector('[data-look="scout-bandana"]')?.textContent).toContain('Earn it from a challenge');
  });
});
