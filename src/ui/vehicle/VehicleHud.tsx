import type { JSX } from 'preact';
import { EN_DRIVE } from '../strings/enDrive';
import type { HudStore } from '../store';
import './vehicle.css';

const D = EN_DRIVE.drive;

function Bar({ label, value, text, warn }: { label: string; value: number; text: string; warn: boolean }): JSX.Element {
  return (
    <div class={`ll-veh-bar${warn ? ' warn' : ''}`}>
      <small>{label}</small>
      <i role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={1} aria-valuenow={value}>
        <b style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
      </i>
      <span>{text}</span>
    </div>
  );
}

/**
 * The vehicle HUD while driving (B35, GAME_PLAN §18): the speed, fuel, the most worn part, the
 * headlights and the trailer behind. It takes the weapon's place at the bottom of the screen.
 */
export function VehicleHud({ hud }: { hud: HudStore }): JSX.Element | null {
  const v = hud.vehicle.value;
  if (!v) return null;
  const touch = hud.inputMode.value === 'touch';
  return (
    <section class="ll-panel ll-veh" aria-label={v.name} role="status">
      <header>
        <strong>{v.name}</strong>
        {v.lights !== null && <span class={`ll-veh-lights${v.lights ? ' on' : ''}`}>{D.lights}</span>}
      </header>
      <div class="ll-veh-speed">
        <b>{v.speed}</b>
        <small>{D.kmh}</small>
      </div>
      <div class="ll-veh-bars">
        {v.fuel && (
          <Bar
            label={D.fuel}
            value={v.fuel.litres / Math.max(1, v.fuel.tank)}
            text={`${v.fuel.litres} / ${v.fuel.tank} L`}
            warn={v.fuel.litres < v.fuel.tank * 0.15}
          />
        )}
        <Bar
          label={D.condition}
          value={v.condition}
          text={v.worst ? `${v.worst} ${Math.round(v.condition * 100)}%` : '100%'}
          warn={v.condition < 0.25}
        />
      </div>
      {v.towing && <p class="ll-veh-tow">{D.towing(v.towing)}</p>}
      {!touch && <p class="ll-veh-hints">{D.hints}</p>}
    </section>
  );
}
