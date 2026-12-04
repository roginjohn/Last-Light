import type { JSX } from 'preact';
import { EN_DRIVE } from '../strings/enDrive';
import type { HudStore } from '../store';
import type { VehicleHudView } from './types';
import './vehicle.css';

const D = EN_DRIVE.drive;

function Bar({
  label,
  value,
  text,
  warn,
  tone,
}: {
  label: string;
  value: number;
  text: string;
  warn: boolean;
  tone?: string;
}): JSX.Element {
  return (
    <div class={`ll-veh-bar${warn ? ' warn' : ''}${tone ? ` ${tone}` : ''}`}>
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
  if (v.boat) return <BoatHud v={v} boat={v.boat} touch={touch} />;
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

/** On the water (B37, mockup 24): knots and how loud it is, fuel with minutes left, the hull and the cargo. */
function BoatHud({ v, boat, touch }: { v: VehicleHudView; boat: NonNullable<VehicleHudView['boat']>; touch: boolean }): JSX.Element {
  return (
    <section class="ll-panel ll-veh ll-boat" aria-label={v.name} role="status">
      <header>
        <strong>{v.name}</strong>
        <small>{boat.sub}</small>
        {v.sail !== undefined && <span class={`ll-veh-lights${v.sail ? ' on' : ''}`}>{v.sail ? D.sailUp : D.sail}</span>}
      </header>
      <div class="ll-veh-speed">
        <b>{boat.knots}</b>
        <small>
          {D.knots} · {D.noise(boat.noise)}
        </small>
      </div>
      <div class="ll-veh-bars">
        {boat.fuel && (
          <Bar label={D.fuel} value={boat.fuel.share} text={D.fuelLeft(boat.fuel.share, boat.fuel.minutes)} warn={boat.fuel.share < 0.15} />
        )}
        <Bar label={D.hull} value={boat.hull} text={`${Math.round(boat.hull * 100)}%`} warn={boat.hull < 0.25} />
        {boat.cargo && (
          <Bar
            label={D.cargo}
            value={boat.cargo.used / Math.max(1, boat.cargo.size)}
            text={D.slots(boat.cargo.used, boat.cargo.size)}
            warn={false}
            tone="cargo"
          />
        )}
      </div>
      {!touch && <p class="ll-veh-hints">{v.sail !== undefined ? `${D.boatHints} · ${D.sailHint}` : D.boatHints}</p>}
    </section>
  );
}
