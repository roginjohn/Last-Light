import type { JSX } from 'preact';
import { EN } from '../strings/en';
import type { HudStore } from '../store';

/** Subtitles for sound cues (B56): the newest at the bottom, an arrow for a sound to the left or right. */
export function Captions({ hud }: { hud: HudStore }): JSX.Element | null {
  const list = hud.captions.value;
  if (list.length === 0) return null;
  return (
    <div class="ll-captions" role="log" aria-live="polite">
      {list.map((c) => (
        <div key={c.id}>
          {c.side < 0 && <b aria-hidden="true">◀</b>}
          {c.text}
          {c.side !== 0 && <span class="ll-sr">{c.side < 0 ? EN.captionLeft : EN.captionRight}</span>}
          {c.side > 0 && <b aria-hidden="true">▶</b>}
        </div>
      ))}
    </div>
  );
}
