import type { JSX } from 'preact';
import { ItemIcon } from '../inventory/ItemIcon';
import { EN } from '../strings/en';
import type { HudStore, SettingsStore } from '../store';

const SCALE = { small: 0.85, medium: 1, large: 1.2 } as const;
const T = EN.touch;

/**
 * Buttons of the action arc (mockup 37/43): size and centre (x left of, y above the safe area's
 * bottom-right corner), in pt. Attack sits in the corner; the others form an arc around it. The
 * square hit boxes of no two buttons overlap (the hit-target audit checks this at every iPhone size).
 */
const ARC = {
  attack: { size: 84, x: 52, y: 52 },
  dodge: { size: 58, x: 147, y: 52 },
  crouch: { size: 52, x: 121, y: 121 },
  swapWeapon: { size: 52, x: 206, y: 103 },
  interact: { size: 64, x: 52, y: 147 },
} as const;

const Glyph = {
  dodge: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 15c3-6 9-8 14-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
      <path d="M16 7l3 3-4 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  ),
  crouch: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="6" r="2.6" fill="currentColor" />
      <path
        d="M9 20l2-5-3-3 4-2 3 3 3 1"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  ),
};

interface ArcButtonProps {
  action: keyof typeof ARC;
  /** The input action it presses, when it isn't its place's own (driving: the crouch place toggles the lights, B35). */
  send?: string | undefined;
  k: number;
  right: boolean;
  held: boolean;
  label: string;
  /** Screen-reader name when it differs from the caption (the context button: "Chop tree, Hold"). */
  name?: string;
  children?: JSX.Element | JSX.Element[] | false | null;
  primary?: boolean;
  ring?: boolean;
}

function ArcButton(p: ArcButtonProps): JSX.Element {
  const a = ARC[p.action];
  const size = a.size * p.k;
  const pos = { [p.right ? 'right' : 'left']: `calc(var(--safe-${p.right ? 'r' : 'l'}) + ${(a.x * p.k - size / 2).toFixed(1)}px)` };
  return (
    <button
      type="button"
      class={`ll-tbtn${p.primary ? ' primary' : ''}${p.ring ? ' ring' : ''}${p.held ? ' down' : ''}`}
      data-touch-action={p.send ?? p.action}
      aria-label={p.name ?? p.label}
      style={{ ...pos, bottom: `calc(var(--safe-b) + ${(a.y * p.k - size / 2).toFixed(1)}px)`, width: `${size}px`, height: `${size}px` }}
    >
      {p.children}
      <small>{p.label}</small>
    </button>
  );
}

/**
 * The action arc's own buttons. Driving (B35, MOBILE_PLAN §4.5): the stick steers; Attack is the horn,
 * Dodge the brake (held), Crouch the lights; Swap is hidden.
 */
function Arc({ hud, k, right, held }: { hud: HudStore; k: number; right: boolean; held: ReadonlySet<string> }): JSX.Element {
  const weapon = hud.weapon.value;
  const driving = hud.vehicle.value !== null;
  const D = EN.drive;
  return (
    <>
      <ArcButton
        action="attack"
        k={k}
        right={right}
        held={held.has('attack')}
        label={driving ? D.horn : weapon?.ammo !== undefined ? `${T.attack} · ${weapon.ammo}` : T.attack}
        name={driving ? D.horn : T.attack}
        primary
      >
        <b>{driving ? D.horn : T.attack}</b>
      </ArcButton>
      <ArcButton action="dodge" k={k} right={right} held={held.has('dodge')} label={driving ? D.brake : T.dodge}>
        {driving ? <b>{D.brake}</b> : Glyph.dodge}
      </ArcButton>
      <ArcButton
        action="crouch"
        send={driving ? 'flashlight' : undefined}
        k={k}
        right={right}
        held={held.has('crouch')}
        label={driving ? D.lights : T.crouch}
      >
        {driving ? <b>{D.lights}</b> : Glyph.crouch}
      </ArcButton>
      {driving && hud.vehicle.value?.sail !== undefined && (
        <ArcButton action="swapWeapon" send="crouch" k={k} right={right} held={held.has('crouch')} label={D.sail}>
          <b>{D.sail}</b>
        </ArcButton>
      )}
      {!driving && (
        <ArcButton action="swapWeapon" k={k} right={right} held={held.has('swapWeapon')} label={T.swap}>
          {weapon ? <ItemIcon item={weapon.item} category="weapon" size={24} /> : null}
        </ArcButton>
      )}
    </>
  );
}

/**
 * Touch controls (M1, MOBILE_PLAN §4): the floating stick where the left thumb is (a faint hint
 * where it will appear when idle) and the action arc. Shown only while touch is the input in use,
 * no menu is open and the phone is sideways. Presses are handled by `platform/touch` through the
 * `data-touch-action` attributes, so these are drawings plus hit areas.
 */
export function TouchOverlay({ hud, settings }: { hud: HudStore; settings: SettingsStore }): JSX.Element | null {
  const s = settings.settings.value;
  if (hud.inputMode.value !== 'touch' || hud.menu.value !== 'none' || hud.layout.value.sizeClass === 'phone-portrait' || hud.build.value)
    return null;
  const k = SCALE[s.touchSize];
  const right = !s.leftHanded;
  const view = hud.touch.value;
  const held = new Set(view.held);
  const prompt = hud.prompt.value;
  const stickR = 60 * k;
  const st = view.stick;
  return (
    <div class="ll-touch" style={{ opacity: s.touchOpacity }} aria-label={T.controls}>
      {st ? (
        <div
          class={`ll-stick${st.sprint ? ' sprint' : ''}`}
          style={{ left: `${st.ox - stickR}px`, top: `${st.oy - stickR}px`, width: `${stickR * 2}px`, height: `${stickR * 2}px` }}
        >
          <i style={{ transform: `translate(${st.kx.toFixed(1)}px, ${st.ky.toFixed(1)}px)` }} />
        </div>
      ) : (
        <div
          class="ll-stick idle"
          style={{
            [right ? 'left' : 'right']: `calc(var(--safe-${right ? 'l' : 'r'}) + 22px)`,
            bottom: 'calc(var(--safe-b) + 18px)',
            width: `${stickR * 2}px`,
            height: `${stickR * 2}px`,
          }}
        >
          <i />
        </div>
      )}
      <Arc hud={hud} k={k} right={right} held={held} />
      {prompt && (
        <ArcButton
          action="interact"
          k={k}
          right={right}
          held={held.has('interact')}
          label={contextCaption(prompt.text, prompt.detail)}
          name={`${prompt.text}, ${prompt.detail}`}
          ring
        >
          <b>{prompt.text.split(' ')[0]}</b>
        </ArcButton>
      )}
    </div>
  );
}

/**
 * The context button's caption under its verb (mockup 37, B55): what it acts on ("Pry" over "crate"),
 * or the prompt's detail when the action is one word. The ring already says it's a hold.
 */
export function contextCaption(text: string, detail: string): string {
  const rest = text.split(' ').slice(1).join(' ');
  return rest || detail;
}
