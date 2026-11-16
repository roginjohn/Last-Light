import type { FeatureModule } from '../app/featureModule';

/**
 * Sound and music (B29, GAME_PLAN §18, ADR 0034): loads after startup in its own chunk (the audio
 * engine and the routes from game events to sounds), and starts playing on the first tap or key.
 * Volumes are in Settings → Sound.
 */
export const audio: FeatureModule = {
  id: 'audio',
  description:
    'Sound and music (B29): effects for combat, zombies, walls, scavenging, the bell, crates, fishing, farming and Scout; ambience by phase and weather; night music layered by threat; ducking; five volume groups in Settings.',
  defaultEnabled: true,
  install({ sim, content, hud, settings, onFrame, debugValue }) {
    if (typeof AudioContext === 'undefined') return;
    let frame: ((dt: number, camera: Parameters<Parameters<typeof onFrame>[0]>[1]) => void) | null = null;
    void import('./audioRoutes').then((m) => (frame = m.attachAudio({ sim, content, hud, settings, debugValue })));
    onFrame((dt, camera) => frame?.(dt, camera));
  },
};
