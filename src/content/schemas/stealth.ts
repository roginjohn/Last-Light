import * as v from 'valibot';

const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.gtValue(0), v.maxValue(1));

/** Noise, light and stealth tuning (B15, GAME_PLAN §5). Distances in metres, times in seconds. */
export const StealthBalanceSchema = v.strictObject({
  /** Footstep noise radius while walking (sprinting uses `ai.sprintNoise`; crouching is silent). */
  walkNoise: NonNegative,
  /** Seconds between footstep noises. */
  footstepEvery: Positive,
  /** A crouching Rook is only noticed from behind or the side within this share of `ai.awareRadius`. */
  crouchAware: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** How far zombies see an unlit Rook in each phase, as a share of their sight range. A lit Rook is seen at full range. */
  darkness: v.strictObject({ day: Share, dusk: Share, night: Share, dawn: Share }),
  /** Silent takedowns on zombies that haven't noticed Rook (never Brutes or night hunters). */
  takedown: v.strictObject({
    /** How close Rook must be, metres (centre to centre). */
    reach: Positive,
    /** Rook must be within this angle (degrees) of straight behind the zombie. */
    behind: v.pipe(v.number(), v.gtValue(0), v.maxValue(180)),
    /** Seconds Rook is busy doing it. */
    time: Positive,
  }),
  /** The flashlight (worn in the tool slot): a cone that lights Rook up and slows zombies in it. */
  flashlight: v.strictObject({
    /** Beam length, metres. */
    range: Positive,
    /** Full beam angle, degrees. */
    angle: v.pipe(v.number(), v.gtValue(0), v.maxValue(120)),
    /** Zombies in the beam move at this share of their speed. */
    slow: Share,
    /** Item consumed to recharge it when it runs flat. */
    battery: v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)),
  }),
});
