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
}
