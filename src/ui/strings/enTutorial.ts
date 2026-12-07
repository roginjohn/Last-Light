/**
 * The Pinewood tutorial's coach card (B59; Tutorial 2.0, B65), the objective line's goals, and the
 * field notes (B65). `{key}` marks are filled with the key in use (rebinding, a pad's buttons).
 */
const same = (text: string) => ({ keyboard: text, gamepad: text, touch: text });

export const EN_TUTORIAL = {
  title: 'Tutorial',
  step: (n: number, of: number) => `Step ${n} of ${of}`,
  day: (d: number) => `Day ${d}`,
  test: 'The first night',
  skip: 'Skip tutorial',
  skipShort: 'Skip',
  complete: 'Tutorial complete',
  completeAccent: 'the masts are yours to find',
  skippedFeed: 'Tutorial skipped · Help can replay it',
  replay: 'Play the tutorial again',
  replayNote: 'The coach card starts over from the first step, from today.',
  replayed: 'Tutorial restarted.',
  /** How far along a step with several parts is. */
  parts: (n: number, of: number) => `${n} of ${of} done`,
  walker: 'A walker is at the fence',
  /** What the objective line under the clock says for each step. */
  goals: {
    move: 'Look around the yard',
    search: 'Search the yard: the crates, the shed, the van',
    equip: 'Pick a weapon',
    fight: 'Deal with the walker at the fence',
    eat: 'Eat something and drink something',
    craft: 'Make a bandage',
    gate: 'Fix the gate before dusk',
    prep: 'Scavenge until dusk, then get inside',
    night: 'Get through the night',
    scout: 'Find the dog',
    scoutFound: 'Teach Scout: Follow, Stay, Guard',
    water: 'Find water for tomorrow',
    free: 'Scavenge, build, get ready for tonight',
    mast: 'Mark Relay Mast 1 on the map',
  },
  /** The goal of each day, on the objective line's first step and the intro's last card. */
  dayGoal: ['Day 1: get through the night', 'Day 2: a friend, and water', 'Day 3: the masts'],
  steps: {
    move: {
      keyboard: 'Walk with W A S D. Shift sprints; it uses stamina.',
      gamepad: 'Walk with the left stick. Click it to sprint; it uses stamina.',
      touch: 'Drag your left thumb to walk. Push past the rim to sprint.',
    },
    search: {
      keyboard: 'Search something in the yard: a crate, the shed or the van. Stand beside it and hold {E}.',
      gamepad: 'Search something in the yard: a crate, the shed or the van. Stand beside it and hold {E}.',
      touch: 'Search something in the yard: a crate, the shed or the van. Stand beside it and hold the hand button.',
    },
    equip: {
      keyboard: 'The crowbar is for prying. Press {2} to take the baseball bat in hand; {X} cycles your weapons.',
      gamepad: 'The crowbar is for prying. Press {2} to take the baseball bat in hand; {X} cycles your weapons.',
      touch: 'The crowbar is for prying. Tap the bat on the quickbar to take it in hand; Swap cycles your weapons.',
    },
    fight: {
      keyboard: 'A walker is at the fence. Go out and click (or {F}) to swing; {Space} dodges a lunge.',
      gamepad: 'A walker is at the fence. Go out and press {Mouse 0} to swing; {Space} dodges a lunge.',
      touch: 'A walker is at the fence. Go out and tap Attack to swing; Dodge gets you out of a lunge.',
    },
    eat: {
      keyboard: 'Food and water run down all day. Press {4} to eat the canned food and {5} to drink a bottle.',
      gamepad: 'Food and water run down all day. Use the canned food and a water bottle from the quickbar.',
      touch: 'Food and water run down all day. Tap the canned food, then the water bottle, on the quickbar.',
    },
    craft: {
      keyboard:
        'Somewhere safe, open the backpack ({Tab}): the world keeps going while it’s open. In Crafting, pick Bandage and hold the craft button.',
      gamepad:
        'Somewhere safe, open the backpack ({Tab}): the world keeps going while it’s open. In Crafting, pick Bandage and hold the craft button.',
      touch:
        'Somewhere safe, tap the backpack: the world keeps going while it’s open. In Crafting, pick Bandage and hold the craft button.',
    },
    gate: {
      keyboard: 'The gate took a beating. Stand at it and hold {E} until it’s whole. {B} builds new walls from the stash’s planks.',
      gamepad: 'The gate took a beating. Stand at it and hold {E} until it’s whole. {B} builds new walls from the stash’s planks.',
      touch: 'The gate took a beating. Stand at it and hold the hand button until it’s whole. The hammer builds new walls.',
    },
    prep: {
      keyboard:
        'That’s the basics. Scavenge until sunset. At dusk: light on ({L}), get inside the walls, and {H} rings the bell for each wave.',
      gamepad:
        'That’s the basics. Scavenge until sunset. At dusk: light on ({L}), get inside the walls, and {H} rings the bell for each wave.',
      touch: 'That’s the basics. Scavenge until sunset. At dusk: light on, get inside the walls, and the bell calls each wave.',
    },
    dusk: same('Night is coming. Get home, inside your walls. The card on the right says what’s coming.'),
    night: {
      keyboard: 'Survive until dawn. Hold {E} at a broken wall to repair it; {H} rings the bell for the next wave.',
      gamepad: 'Survive until dawn. Hold {E} at a broken wall to repair it; {H} rings the bell for the next wave.',
      touch: 'Survive until dawn. Hold the hand button at a broken wall to repair it; the bell calls the next wave.',
    },
    scout: same('Something’s whining by the van, outside the gate. Go and see.'),
    scoutFound: {
      keyboard: 'Scout’s with you. Press {G} for his commands and give him each: Follow, Stay and Guard.',
      gamepad: 'Scout’s with you. Press {G} for his commands and give him each: Follow, Stay and Guard.',
      touch: 'Scout’s with you. Tap his button for his commands and give him each: Follow, Stay and Guard.',
    },
    water: same(
      'Drink a bottle, then get another into your pack: from the stash (the rain tank fills it when it rains) or a kitchen in town.',
    ),
    free: same('Good. The afternoon is yours: scavenge, build, and be home by dusk.'),
    mast: {
      keyboard: 'Five relay masts could call for help. Open the map ({M}), find Relay Mast 1 and click it to set a waypoint.',
      gamepad: 'Five relay masts could call for help. Open the map from the backpack, find Relay Mast 1 and set a waypoint on it.',
      touch: 'Five relay masts could call for help. Tap the clock for the map, find Relay Mast 1 and tap it to set a waypoint.',
    },
  },
} as const;

/** The field notes (B65): a hint the first time something matters, kept in the Journal. */
export const EN_HINTS = {
  page: 'Field notes',
  pageNote: 'Hints from the road, kept as they came. Settings › Gameplay turns them off.',
  empty: 'Nothing yet. They come as you need them.',
  feed: 'Field note',
  setting: 'Hints',
  settingNote: 'A field note when something first matters: at most one every 90 seconds.',
  notes: {
    stamina: { title: 'Out of breath', text: 'Low on stamina? Stop sprinting for a few seconds. Shift sprints.' },
    hunger: { title: 'Hungry', text: 'Your stomach’s talking. Eat something from the quickbar or the backpack before it starts to hurt.' },
    thirst: { title: 'Thirsty', text: 'Thirst comes faster than hunger. The rain tank fills the stash with bottles when it rains.' },
    weapon: { title: 'Worn weapon', text: 'Your weapon is about to break. Have another on the quickbar and swap before it goes.' },
    brute: { title: 'A Brute', text: 'Brutes go for the gate. Meet them in the open with room to dodge, not at the wall.' },
    scout: { title: 'Scout’s hurt', text: 'Scout limps home when he’s badly hurt. Let him rest: he’s whole again at dawn.' },
  },
} as const;
