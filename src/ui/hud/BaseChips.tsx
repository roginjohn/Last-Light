import type { JSX } from 'preact';
import { EN } from '../strings/en';
import type { HudStore } from '../store';

/** Power and traps at a glance (B23, mockup 14): fuel, battery, lights and traps, under the vitals. */
export function BaseChips({ hud }: { hud: HudStore }): JSX.Element | null {
  const b = hud.base.value;
  if (!b) return null;
  const P = EN.power;
  const chips: { id: string; text: string; low: boolean }[] = [];
  if (b.fuel !== null) chips.push({ id: 'fuel', text: P.fuel(Math.round(b.fuel * 100)), low: b.fuel < 0.2 });
  if (b.charge !== null) chips.push({ id: 'battery', text: P.battery(Math.round(b.charge * 100)), low: b.charge < 0.2 });
  if (b.lights) chips.push({ id: 'lights', text: P.lights(b.lights[0], b.lights[1]), low: false });
  if (b.traps) chips.push({ id: 'traps', text: P.traps(b.traps[0], b.traps[1]), low: b.traps[0] < b.traps[1] });
  if (chips.length === 0) return null;
  return (
    <div class="ll-base-chips" role="status" aria-label="Base">
      {chips.map((c) => (
        <span key={c.id} class={`ll-chip ${c.id}${c.low ? ' low' : ''}${c.id === 'fuel' && b.running ? ' on' : ''}`}>
          {c.text}
        </span>
      ))}
    </div>
  );
}

/** Cold, heat, toxin and the mask's filter (B44): chips with ready text from the hazards chunk; red when it hurts. */
export function HazardChips({ hud }: { hud: HudStore }): JSX.Element | null {
  const chips = hud.hazards.value?.chips;
  if (!chips?.length) return null;
  return (
    <div class="ll-base-chips ll-hazard-chips" role="status" aria-label="Hazards">
      {chips.map((c) => (
        <span key={c.id} class={`ll-chip ${c.id}${c.low ? ' low' : ''}`}>
          {c.text}
        </span>
      ))}
    </div>
  );
}
