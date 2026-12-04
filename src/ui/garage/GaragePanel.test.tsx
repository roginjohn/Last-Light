// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it } from 'vitest';
import { GaragePanel } from './GaragePanel';
import type { GarageActions, GarageSlotView, GarageView } from './types';

const slot = (over: Partial<GarageSlotView>): GarageSlotView => ({
  id: 'wheels',
  name: 'Wheels',
  part: null,
  detail: 'Needed to drive',
  quality: 0,
  wear: 0,
  required: true,
  locked: false,
  working: null,
  choices: [],
  removeReason: null,
  ...over,
});

const VIEW: GarageView = {
  heading: 'Garage · base station',
  empty: null,
  vehicles: [
    {
      uid: 1,
      name: 'Bicycle',
      kind: 'Bicycle',
      sub: 'craft · 0 slots',
      title: 'Bicycle · 1 / 3 parts',
      slots: [
        slot({
          choices: [{ item: 'bike-wheels', name: 'Bike wheels', quality: 2, wear: 0.375, count: 1, detail: '+16 km/h', reason: null }],
        }),
        slot({ id: 'drive', name: 'Chain and pedals' }),
        slot({ id: 'seat', name: 'Saddle', part: 'Saddle', detail: 'rough · 100%', quality: 1, wear: 1 }),
      ],
      stats: [{ label: 'Top speed', value: '0 km/h' }],
      ready: false,
      status: 'Needs: Wheels, Chain and pedals.',
    },
  ],
  starts: [],
  job: null,
  note: 'Every part wears.',
  away: false,
  times: [20, 10, 10],
  repairCost: '2 scrap metal, 1 tape',
};

function setup(view: GarageView = VIEW, phone = false) {
  const calls: string[] = [];
  const a: GarageActions = {
    install: (v, s, i) => calls.push(`install ${v} ${s} ${i}`),
    remove: (v, s) => calls.push(`remove ${v} ${s}`),
    cancel: () => calls.push('cancel'),
    start: (f) => calls.push(`start ${f}`),
    repair: (v, s) => calls.push(`repair ${v} ${s}`),
    haul: (v, l) => calls.push(`haul ${v} ${l}`),
    look: (v, p, d) => calls.push(`look ${v} ${p} ${d}`),
    name: (v, n) => calls.push(`name ${v} ${n}`),
  };
  const root = document.createElement('div');
  act(() => render(<GaragePanel v={view} a={a} phone={phone} />, root));
  const click = (sel: string) => act(() => root.querySelector<HTMLElement>(sel)!.click());
  return { root, calls, click };
}

describe('GaragePanel (B34, mockup 25)', () => {
  it('slots as tiles: empty ones dashed, needed ones marked, fitted ones with quality bars', () => {
    const { root } = setup();
    expect(root.querySelectorAll('.ll-garage-slot')).toHaveLength(3);
    expect(root.querySelectorAll('.ll-garage-slot.needed')).toHaveLength(2);
    expect(root.querySelector('[data-slot="seat"] .ll-garage-bars')?.getAttribute('aria-label')).toBe('Quality 1 of 3, 100%');
    expect(root.textContent).toContain('Pick a slot');
  });

  it('picking an empty slot lists the parts on hand; Install sends the command', () => {
    const { root, calls, click } = setup();
    click('[data-slot="wheels"]');
    expect(root.querySelector('.ll-garage-choice')?.textContent).toContain('Bike wheels');
    expect(root.querySelector('[data-fit="bike-wheels"]')?.textContent).toBe('Install part · 20 s');
    click('[data-fit="bike-wheels"]');
    expect(calls).toEqual(['install 1 wheels bike-wheels']);
    click('[data-slot="drive"]');
    expect(root.textContent).toContain('You have no parts for this slot');
  });

  it('a fitted part can be taken off; away from home the empty slot says why nothing is listed', () => {
    const { calls, click } = setup();
    click('[data-slot="seat"]');
    click('[data-remove="seat"]');
    expect(calls).toEqual(['remove 1 seat']);
    const away = setup({ ...VIEW, away: true }, true);
    expect(away.root.querySelector('.ll-garage.phone')).not.toBeNull();
    away.click('[data-slot="drive"]');
    expect(away.root.textContent).toContain('Away from home');
  });

  it('the lift’s job shows with Stop; a refused part can’t be fitted', () => {
    const v: GarageView = { ...VIEW, job: { uid: 1, slot: 'drive', label: 'Fitting the chain · 12 s', progress: 0.4, left: '12 s' } };
    v.vehicles = [
      { ...VIEW.vehicles[0]!, slots: [slot({ choices: [{ ...VIEW.vehicles[0]!.slots[0]!.choices[0]!, reason: 'Lift busy' }] })] },
    ];
    const { root, calls, click } = setup(v);
    expect(root.querySelector('.ll-garage-job')?.textContent).toContain('Fitting the chain · 12 s');
    click('.ll-garage-job button');
    expect(calls).toEqual(['cancel']);
    click('[data-slot="wheels"]');
    expect(root.querySelector<HTMLButtonElement>('[data-fit="bike-wheels"]')!.disabled).toBe(true);
  });
});

describe('GaragePanel (B49): paint, decal and name', () => {
  const looks = {
    paints: [
      { id: 'factory', name: 'As it came', color: '' },
      { id: 'night', name: 'Night blue', color: '#2c3a52' },
    ],
    decals: [
      { id: 'none', name: 'None' },
      { id: 'flames', name: 'Flames' },
    ],
    paint: 'factory',
    decal: 'none',
    cost: '1 paint can',
    why: null as string | null,
  };
  const withLooks = (over: Partial<typeof looks> = {}): GarageView => ({
    ...VIEW,
    vehicles: [{ ...VIEW.vehicles[0]!, looks: { ...looks, ...over } }],
  });

  it('pick a colour and a decal, then repaint; the same look can’t be applied again', () => {
    const { root, calls, click } = setup(withLooks());
    expect(root.querySelector('[data-paint]')).toBeNull(); // folded away until asked for
    click('[data-looks]');
    const apply = () => root.querySelector<HTMLButtonElement>('[data-look]')!;
    expect(apply().disabled).toBe(true);
    expect(apply().textContent).toBe('It already looks like that');
    click('[data-paint="night"]');
    click('[data-decal="flames"]');
    expect(apply().textContent).toBe('Repaint (1 paint can)');
    click('[data-look]');
    expect(calls).toEqual(['look 1 night flames']);
  });

  it('without a paint can it says so; a name is sent trimmed', () => {
    const { root, calls } = setup(withLooks({ why: 'None on hand' }));
    act(() => root.querySelector<HTMLElement>('[data-looks]')!.click());
    act(() => root.querySelector<HTMLElement>('[data-paint="night"]')!.click());
    expect(root.querySelector<HTMLButtonElement>('[data-look]')!.disabled).toBe(true);
    expect(root.querySelector('[data-look]')!.textContent).toBe('None on hand');
    const input = root.querySelector<HTMLInputElement>('[data-name-input]')!;
    act(() => {
      input.value = '  Old Moby ';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => root.querySelector<HTMLElement>('[data-rename]')!.click());
    expect(calls).toEqual(['name 1 Old Moby']);
  });
});
