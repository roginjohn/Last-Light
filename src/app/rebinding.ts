import { effect, type ReadonlySignal } from '@preact/signals';
import type { Settings } from '../core/settings';
import { DEFAULT_BINDINGS, type InputState } from '../platform/input';
import type { HudStore } from '../ui/store';

/**
 * Keeps the input's bindings and the HUD's prompt keys in step with the settings (B56, ADR 0061).
 * With no changes and no gamepad in use there is nothing to do, so the rebinding code loads only
 * once a key is rebound or a pad is used. Returns a function that stops it.
 */
export function syncBindings(input: InputState, settings: ReadonlySignal<Settings>, hud: HudStore): () => void {
  let applied: Settings['keyBindings'] = {};
  let generation = 0;
  return effect(() => {
    const overrides = settings.value.keyBindings;
    const mode = hud.inputMode.value;
    const run = ++generation;
    if (!Object.keys(overrides).length && mode !== 'gamepad') {
      if (applied !== overrides && Object.keys(applied).length) input.setBindings(DEFAULT_BINDINGS);
      applied = overrides;
      hud.keyLabels.value = {};
      return;
    }
    void import('../platform/bindings').then((b) => {
      if (run !== generation) return; // a newer change won
      const merged = b.mergeBindings(overrides);
      if (applied !== overrides) input.setBindings(merged); // only when they changed: nothing held is dropped otherwise
      applied = overrides;
      hud.keyLabels.value = b.keyLabels(merged, mode);
    });
  });
}
