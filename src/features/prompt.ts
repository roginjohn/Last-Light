import type { HudStore } from '../ui/store';

export type Prompt = { key: string; text: string; detail: string; progress?: number };

/** A prompt a module owns: shown while `next` gives one, cleared (if still its own) when it stops. */
export function ownPrompt(hud: HudStore): (next: Prompt | null) => void {
  let ours = '';
  return (next) => {
    if (next) {
      ours = next.text;
      hud.set(hud.prompt, next);
    } else if (ours) {
      if (hud.prompt.peek()?.text === ours) hud.set(hud.prompt, null);
      ours = '';
    }
  };
}

/** A line in the HUD's feed. */
export const feedOf = (hud: HudStore) => (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
