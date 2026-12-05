// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it } from 'vitest';
import { createHudStore } from '../store';
import { Hud } from './Hud';

describe('HUD', () => {
  it('the wave card (B19): the dusk forecast with the Big Night lead, the next wave with the bell', () => {
    const hud = createHudStore();
    let rung = 0;
    hud.actions.bell = () => rung++;
    const host = document.createElement('div');
    document.body.appendChild(host);
    act(() => render(<Hud hud={hud} />, host));
    const rows = [
      { zombie: 'walker', name: 'Walkers', count: 18, note: 'massing west side' },
      { zombie: 'horde-boss', name: 'Horde boss', count: 1, note: 'at the gate' },
    ];
    act(() =>
      hud.set(hud.waves, { kind: 'tonight', night: 7, big: true, seconds: 40, rows, total: 19, waves: 3, bell: false, bellBonus: 20 }),
    );
    const card = host.querySelector('.ll-waves');
    expect(card?.getAttribute('aria-label')).toBe('Tonight · Big Night');
    expect(card?.textContent).toContain('The horde boss leads it');
    expect(card?.textContent).toContain('×18');
    expect(host.querySelector('.ll-bell')).toBeNull();
    act(() => hud.set(hud.waves, { kind: 'next', night: 7, big: true, seconds: 48, rows, total: 19, waves: 3, bell: true, bellBonus: 20 }));
    expect(host.querySelector('.ll-waves')?.getAttribute('aria-label')).toBe('Next wave · 0:48');
    act(() => (host.querySelector('.ll-bell') as HTMLButtonElement).click());
    expect(rung).toBe(1);
    act(() => hud.set(hud.waves, null));
    expect(host.querySelector('.ll-waves')).toBeNull();
  });

  it('shows vitals, weapon, the night card, the feed and prompts, and follows the store', () => {
    const hud = createHudStore();
    const host = document.createElement('div');
    document.body.appendChild(host);
    act(() => render(<Hud hud={hud} />, host));
    const meter = (label: string) => host.querySelector(`[role=meter][aria-label=${label}]`);
    act(() => hud.set(hud.vitals, { health: 64, healthMax: 100, stamina: 30, staminaMax: 100, down: false }));
    expect(meter('Health')?.getAttribute('aria-valuenow')).toBe('64');
    expect((meter('Stamina')?.firstElementChild as HTMLElement).style.width).toBe('30.0%');
    expect(host.textContent).toContain('Bare hands');
    act(() => hud.set(hud.weapon, { item: 'crowbar', name: 'Crowbar', durability: 60, durabilityMax: 120 }));
    expect(host.querySelector('[aria-label=Weapon]')?.textContent).toContain('Crowbar');
    expect(meter('Durability')?.getAttribute('aria-valuenow')).toBe('60');
    expect(host.querySelector('[aria-label=Clock]')).toBeNull(); // sandbox: no clock card
    act(() =>
      hud.set(hud.night, {
        phase: 'wave',
        night: 2,
        big: false,
        wave: 1,
        waves: 2,
        timeLeft: 90,
        alive: 5,
        wallsStanding: 16,
        wallsTotal: 18,
        canRepair: true,
        repairing: false,
        backpack: false,
      }),
    );
    expect(host.querySelector('[aria-label=Clock]')?.textContent).toBe('Wave 2 of 2 · 5 left · Walls 16/18');
    act(() => hud.set(hud.clock, { day: 2, time: '21:30', phase: 'night', phaseLeft: 200, cycle: 0.6, segments: [0.5, 0.1, 0.35, 0.05] }));
    const card = host.querySelector('[aria-label=Clock]');
    expect(card?.querySelector('strong')?.textContent).toBe('Night 2 · 21:30');
    expect(card?.querySelectorAll('.ll-cycle i')).toHaveLength(4);
    expect((card?.querySelector('.ll-cycle b') as HTMLElement).style.left).toBe('60.00%');
    act(() => hud.set(hud.prompt, { key: 'E', text: 'Repair wall', detail: 'Hold to repair' }));
    expect(host.querySelector('.ll-prompt')?.textContent).toBe('ERepair wallHold to repair');
    // By touch the key letter gives way to a hand (mockup 37, B55).
    act(() => {
      hud.inputMode.value = 'touch';
    });
    expect(host.querySelector('.ll-prompt .ll-key svg[aria-label=hold]')).not.toBeNull();
    expect(host.querySelector('.ll-prompt')?.textContent).toBe('Repair wallHold to repair');
    act(() => {
      hud.inputMode.value = 'keyboard';
    });
    act(() => hud.pushFeed('Walker down', '', 0));
    expect(host.querySelector('.ll-feed')?.textContent).toBe('Walker down');
    act(() => hud.set(hud.vitals, { health: 0, healthMax: 100, stamina: 0, staminaMax: 100, down: true }));
    expect(host.querySelector('.ll-down')?.textContent).toContain('You’re down');
    expect(host.querySelector('.ll-prompt')).toBeNull(); // no prompts while down
    act(() => render(null, host));
    host.remove();
  });

  it('a held prompt fills a progress bar (B14); food and water show with warnings (B16); the Build button needs a base (B17)', () => {
    const hud = createHudStore();
    const host = document.createElement('div');
    document.body.appendChild(host);
    act(() => render(<Hud hud={hud} />, host));
    act(() => hud.set(hud.prompt, { key: 'E', text: 'Pry crate', detail: 'Keep holding…', progress: 0.4 }));
    expect(host.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('40');
    act(() => hud.set(hud.prompt, { key: 'E', text: 'Pry crate', detail: 'Hold', progress: 0 }));
    expect(host.querySelector('[role=progressbar]')).toBeNull();
    act(() => hud.set(hud.needs, { food: 20, foodMax: 100, water: 0, waterMax: 100, foodLevel: 1, waterLevel: 3, infection: -1 }));
    expect(host.querySelector('[role=meter][aria-label="Food: low"]')).not.toBeNull();
    expect(host.querySelector('[role=meter][aria-label="Water: empty: losing health"]')).not.toBeNull();
    expect(host.querySelector('[aria-label=Build]')).toBeNull(); // no base, no building
    // The game sets build actions up before the UI mounts (features install first).
    hud.actions.build = { ...hud.actions.build, available: () => true };
    const again = document.createElement('div');
    act(() => render(<Hud hud={hud} />, again));
    expect(again.querySelector('[aria-label=Build]')).not.toBeNull();
    // Portrait pauses play behind the rotate card: Build and the flashlight go, the menus stay.
    act(() => hud.set(hud.layout, { ...hud.layout.value, sizeClass: 'phone-portrait' }));
    expect(again.querySelector('[aria-label=Build]')).toBeNull();
    expect(again.querySelector('[aria-label="Pause menu"]')).not.toBeNull();
  });
});
