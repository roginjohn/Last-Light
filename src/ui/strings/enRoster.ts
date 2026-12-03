/**
 * The full zombie roster's text (B45, mockup 10): feed lines, the field guide and the radio's
 * warnings as the zombies change. Loads with the roster chunk, after startup.
 */
export const EN_ROSTER = {
  feed: {
    grab: 'A Crawler grabbed your legs!',
    found: 'Something was hiding there: a Crawler',
    draw: 'A Screamer is drawing breath. Stop it!',
    cut: 'You cut the Screamer off',
    shriek: (called: number) => (called > 0 ? `A Screamer shrieked: ${called} more coming` : 'A Screamer shrieked'),
    cloud: 'The Bloater burst: toxic cloud',
    gassed: (masked: boolean) => (masked ? 'Your mask keeps the cloud out' : 'Toxic cloud! Get out of it'),
    met: (name: string) => `New in your field guide: ${name}`,
    horde: {
      spotted: (n: number) => `A roaming horde, about ${n} strong. It's on your map`,
      near: 'The horde is close',
      wiped: 'You wiped out a horde',
    },
  },
  /** The radio's warning at dusk as the zombies change (GAME_PLAN §7). */
  evolve: {
    armor: 'Radio: walkers out there are wearing scrap armor now. Blunt weapons and traps work best.',
    packs: 'Radio: Screamers are moving in packs of three. Kill them before they call the rest.',
    escorts: 'Radio: the big one brings escorts now. Get the defenses ready.',
  } as Record<string, string>,
  guide: {
    title: 'Field guide',
    met: (n: number, total: number) => `${n} of ${total} met`,
    unknown: 'Not met yet',
    counter: 'Counter',
    threat: (n: number) => `Threat ${n} of 3`,
    /** Per zombie id: threat 1–3, what it does, and its counter (mockup 10). */
    entries: {
      walker: { threat: 1, role: 'Slow and comes in crowds. Leans on walls until they give way.', counter: 'Any melee · good walls' },
      runner: { threat: 2, role: 'Fast and fragile. Rushes any gap and flanks you on runs.', counter: 'Close gaps · spike traps' },
      brute: { threat: 3, role: 'Big and armored. Smashes gates and shrugs off light.', counter: 'Traps · blunt weapons · keep moving' },
      crawler: { threat: 1, role: 'Hides under cars and in grass. Grabs your legs.', counter: 'Flashlight · Scout’s nose · check corners' },
      screamer: { threat: 2, role: 'Its shriek calls every zombie within 100 m.', counter: 'Kill it quietly and fast' },
      bloater: { threat: 2, role: 'Bursts into a toxic cloud. Never hit it up close.', counter: 'Traps · a long reach · gas mask' },
      drowned: { threat: 2, role: 'Lurks in shallows and under docks.', counter: 'Light · boats · avoid wading' },
      'armored-walker': { threat: 2, role: 'A walker in scrap armor, from about night 15.', counter: 'Blunt weapons · traps' },
      'horde-boss': { threat: 3, role: 'Leads Big Nights (every 7th). Drops a blueprint.', counter: 'Prepared defenses' },
    } as Record<string, { threat: number; role: string; counter: string }>,
  },
};
