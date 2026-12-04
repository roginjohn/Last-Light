/** The vehicle HUD while driving (B35). */
export interface VehicleHudView {
  name: string;
  /** km/h, rounded. */
  speed: number;
  /** Litres left and the tank, or null (the bicycle needs none). */
  fuel: { litres: number; tank: number } | null;
  /** The most worn part's durability left, 0..1, and its slot's name. */
  condition: number;
  worst: string;
  /** Headlights on, or null without any. */
  lights: boolean | null;
  /** The trailer behind, if any. */
  towing: string | null;
  /** A boat with a sail (B49): whether it's up; left out without one. */
  sail?: boolean;
  /**
   * On the water (B37, mockup 24): speed in knots instead, the outboard's line ('"Gull" · Mk II
   * outboard'), how loud it is, fuel as a share with minutes left, the hull and the cargo.
   */
  boat?: {
    sub: string;
    knots: number;
    noise: string;
    fuel: { share: number; minutes: number } | null;
    hull: number;
    cargo: { used: number; size: number } | null;
  };
}
