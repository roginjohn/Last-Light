import type { FeatureModule } from '../app/featureModule';
import { registerClock } from '../sim/time';
import { formatHour } from '../ui/hud/clockText';

export const clock: FeatureModule = {
  id: 'clock',
  description:
    'The day/night cycle (B12): day, dusk, night and dawn on a deterministic clock (~13.5 min), light that changes through the day, and the clock card. Off in the `?spawns=` sandbox.',
  defaultEnabled: true,
  install({ sim, content, time, setHour, onFrame, hud, debugValue }) {
    if (!time) return; // sandbox: fixed lighting
    const clock = registerClock(sim, content);
    if (time.phase !== 'day' || time.left !== undefined || time.day !== undefined) clock.jumpTo(time.phase, time.left, time.day);
    const total = clock.lengths.reduce((a, b) => a + b, 0);
    const segments = clock.lengths.map((l) => l / total);
    onFrame(() => {
      const hour = clock.hour();
      setHour(hour);
      hud.set(hud.clock, {
        day: clock.day(),
        time: formatHour(hour),
        phase: clock.phase(),
        phaseLeft: Math.ceil(clock.phaseLeft()),
        cycle: Math.round(clock.cycle() * 500) / 500, // the marker moves in 0.2% steps
        segments,
      });
    });
    debugValue('time.day', () => clock.day());
    debugValue('time.phase', () => clock.phase());
    debugValue('time.clock', () => formatHour(clock.hour()));
  },
};
