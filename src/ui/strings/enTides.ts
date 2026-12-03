/**
 * Horde Tides' text (B47, GAME_PLAN §15.2, mockup 29): prompts at cars, blown bridges and the
 * lookout, and feed lines. Loads with the tides chunk, after startup.
 */
export const EN_TIDES = {
  alarm: 'Rig the car alarm',
  wailing: 'The alarm is wailing',
  rebuild: (bridge: string) => `Rebuild ${bridge}`,
  lookout: (name: string) => `Look out from ${name}`,
  needs: (what: string, cost: string) => `${what}: needs ${cost}`,
  charge: (bridge: string) => `Use the bridge charge to blow ${bridge}`,
  fuse: (bridge: string, s: number) => `Charge on ${bridge}: ${Math.ceil(s)} s. Get clear!`,
  feed: {
    spotted: (size: number) => `A horde tide, ~${size} strong. It's on your map`,
    near: (size: number) => `The tide is here: ~${size} of them`,
    wiped: 'The tide is broken: none of it is left',
    turned: {
      firework: 'The tide turns toward the fireworks',
      radio: 'The tide turns toward the looping radio',
      pile: 'The tide catches the rot and turns',
      alarm: 'The tide turns toward the car alarm',
      horn: 'The tide turns toward the horn',
      glow: 'The tide turns toward the lights',
    } as Record<string, string>,
    camped: (size: number) => `A tide of ~${size} is camped round home. Tonight it comes over the walls`,
    struck: 'The tide breaks on your walls',
    set: {
      firework: 'Firework set: it goes up in seconds',
      radio: 'The radio loops static and old songs',
      pile: 'The pumpkins rot where you left them',
      alarm: 'The car alarm wails',
      charge: 'Charge set. Get off the bridge!',
    } as Record<string, string>,
    refused: {
      charge: 'Set a charge by a bridge over the river',
      alarm: "This car's alarm is already going",
      other: "Can't set that here",
    },
    blown: (bridge: string) => `${bridge} is gone. Nothing crosses there now`,
    rebuilt: (bridge: string) => `${bridge} stands again`,
    lookout: (n: number) =>
      n === 0
        ? 'No tides in sight from up here'
        : n === 1
          ? 'One tide in sight: marked on your map'
          : `${n} tides in sight: marked on your map`,
  },
};
