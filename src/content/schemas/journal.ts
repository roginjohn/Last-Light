import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(48));
const Text = v.pipe(v.string(), v.minLength(1), v.maxLength(420));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Whole = v.pipe(v.number(), v.integer(), v.minValue(0));
const Color = v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/, 'a colour is #rrggbb'));

/**
 * One journal entry (B53): a note, a tape or a photo, found by searching a container on a tile of its
 * kit. Each search there turns up the kit's next entry not yet found (in the order they're listed).
 */
const EntrySchema = v.strictObject({
  id: Id,
  /** Its heading: where it was found ("Hale Farm, kitchen table"). */
  title: Name,
  /** The map kit whose containers hold it. */
  kit: Id,
  /** What it says (a tape's words; a photo described). */
  text: Text,
  /** Who wrote or recorded it, or who is in the photo. */
  by: v.optional(Name),
  /** A hidden stash this entry points to: the stash is pinned on the map once it's read. */
  clue: v.optional(Id),
});

/** A set of entries (B53): finding them all gives XP and lets a decor piece be built at home. */
const SetSchema = v.strictObject({
  id: Id,
  name: Name,
  kind: v.picklist(['notes', 'tapes', 'photos']),
  /** Shown as "?" until its first entry is found. */
  locked: v.optional(v.boolean(), false),
  reward: v.strictObject({
    xp: Whole,
    /** A decor structure (its `set` names this set) that can be built once the set is complete. */
    decor: Id,
  }),
  entries: v.pipe(v.array(EntrySchema), v.minLength(1)),
});

/** A hidden stash (B53): pinned on the map by its clue, dug up with a held E (needs no tool). */
const StashSchema = v.strictObject({
  id: Id,
  name: Name,
  x: v.number(),
  z: v.number(),
  /** The clue's words on the map pin ("under the old well"). */
  hint: Name,
  items: v.pipe(v.array(v.strictObject({ item: Id, count: Count })), v.minLength(1)),
});

/** What a challenge or a logbook line counts (each from one game event). */
export const TRACKS = [
  'search',
  'trunk',
  'takedown',
  'kill',
  'night',
  'quiet-night',
  'clean-night',
  'clean-big-night',
  'mast',
  'fish',
  'harvest',
  'craft',
  'trade',
  'recruit',
  'grid',
  'entry',
  'stash',
  'set',
  'level',
  'outpost',
  'rescued',
  'start',
] as const;
const Track = v.picklist(TRACKS);

const ChallengeSchema = v.strictObject({
  id: Id,
  kind: v.picklist(['daily', 'weekly']),
  /** "Pry open 10 car trunks". */
  text: Name,
  track: Track,
  target: Count,
  /** The cosmetic it gives (cosmetic rewards only). */
  reward: Id,
});

/** A cosmetic (B53): it changes a look, never a number. */
const CosmeticSchema = v.strictObject({
  id: Id,
  name: Name,
  /** Rook (a badge, a bandana or a cap), Scout (a bandana) or a vehicle paint (Garage tab). */
  slot: v.picklist(['rook', 'scout', 'paint']),
  shape: v.picklist(['badge', 'bandana', 'cap', 'paint']),
  color: Color,
});

/** One line of Rook's lineman logbook (B53): written the moment its track reaches `n`. */
const LogSchema = v.strictObject({
  id: Id,
  on: Track,
  n: Count,
  title: Name,
  text: Text,
});

/**
 * The journal and challenges (B53, GAME_PLAN §16, mockup 22). The sets and stashes are the map's
 * (an overlay replaces them); the logbook, the survivors' stories, the challenges and the cosmetics
 * are the same everywhere.
 */
export const JournalBalanceSchema = v.strictObject({
  /** The lootable kinds a note can be found in (containers; not trees and rocks). */
  kinds: v.pipe(v.array(Id), v.minLength(1)),
  sets: v.pipe(v.array(SetSchema), v.minLength(1)),
  stashes: v.optional(v.array(StashSchema), []),
  /** Digging a stash up: reach from its spot, metres, and the hold, seconds. */
  dig: v.strictObject({ reach: Positive, hold: Positive }),
  logbook: v.pipe(v.array(LogSchema), v.minLength(1)),
  /** A survivor's story, by role, written when they join ("{name}" is their name). */
  stories: v.record(Id, Text),
  challenges: v.strictObject({
    daily: Count,
    weekly: Count,
    pool: v.pipe(v.array(ChallengeSchema), v.minLength(1)),
  }),
  cosmetics: v.pipe(v.array(CosmeticSchema), v.minLength(1)),
});
