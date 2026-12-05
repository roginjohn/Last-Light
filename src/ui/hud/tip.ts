import type { HudStore } from '../store';

/**
 * A tooltip (B59): the action's name and the key or button it's on now (rebinding and the gamepad,
 * B56), shown on hover and on keyboard or gamepad focus. Touch has no hover, and no key to show.
 */
export function tip(hud: HudStore, label: string, key?: string): { 'data-tip': string } {
  const k = key && hud.inputMode.value !== 'touch' ? (hud.keyLabels.value[key] ?? key) : '';
  return { 'data-tip': k ? `${label} · ${k}` : label };
}
