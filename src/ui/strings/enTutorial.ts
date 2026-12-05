/** The Pinewood tutorial's coach card (B59). `{key}` marks are filled with the key in use. */
export const EN_TUTORIAL = {
  title: 'Tutorial',
  step: (n: number, of: number) => `Step ${n} of ${of}`,
  test: 'The first night',
  skip: 'Skip tutorial',
  skipShort: 'Skip',
  complete: 'Tutorial complete',
  completeAccent: 'you made it through the night',
  skippedFeed: 'Tutorial skipped · Help can replay it',
  replay: 'Play the tutorial again',
  replayNote: 'The coach card starts over from the first step in this game.',
  replayed: 'Tutorial restarted.',
  steps: {
    move: {
      keyboard: 'Walk with W A S D. Shift sprints; it uses stamina.',
      gamepad: 'Walk with the left stick.',
      touch: 'Drag your left thumb to walk. Push past the rim to sprint.',
    },
    search: {
      keyboard: 'Search something: a crate, a car or a tree. Stand beside it and hold {E}.',
      gamepad: 'Search something: a crate, a car or a tree. Stand beside it and hold {E}.',
      touch: 'Search something: a crate, a car or a tree. Stand beside it and hold the hand button.',
    },
    craft: {
      keyboard:
        'Somewhere safe, open the backpack ({Tab}): the world keeps going while it’s open. In Crafting, pick Bandage and hold the craft button.',
      gamepad:
        'Somewhere safe, open the backpack ({Tab}): the world keeps going while it’s open. In Crafting, pick Bandage and hold the craft button.',
      touch:
        'Somewhere safe, tap the backpack: the world keeps going while it’s open. In Crafting, pick Bandage and hold the craft button.',
    },
    build: {
      keyboard: 'Press {B} to build. Put a Wood wall in a gap of your fence: the planks come from the stash.',
      gamepad: 'Press {B} to build. Put a Wood wall in a gap of your fence: the planks come from the stash.',
      touch: 'Tap the hammer to build. Drag a Wood wall into a gap of your fence and tap ✓.',
    },
    ready: {
      keyboard: 'That’s the basics. Scavenge until sunset: at night they come for your walls.',
      gamepad: 'That’s the basics. Scavenge until sunset: at night they come for your walls.',
      touch: 'That’s the basics. Scavenge until sunset: at night they come for your walls.',
    },
    dusk: {
      keyboard: 'Night is coming. Get home, inside your walls. The card on the right says what’s coming.',
      gamepad: 'Night is coming. Get home, inside your walls. The card on the right says what’s coming.',
      touch: 'Night is coming. Get home, inside your walls. The card on the right says what’s coming.',
    },
    night: {
      keyboard: 'Survive until dawn. Hold {E} at a broken wall to repair it; {H} rings the bell for the next wave.',
      gamepad: 'Survive until dawn. Hold {E} at a broken wall to repair it; {H} rings the bell for the next wave.',
      touch: 'Survive until dawn. Hold the hand button at a broken wall to repair it; the bell calls the next wave.',
    },
  },
} as const;
