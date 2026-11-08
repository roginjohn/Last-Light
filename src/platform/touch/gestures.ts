/** Two-finger gestures (M1): pinch and twist between two pointer snapshots. Pure, unit-tested. */
export interface Point {
  x: number;
  y: number;
}

export interface TwoFinger {
  /** log of the distance ratio: positive = fingers apart (zoom in). */
  pinch: number;
  /** Change of the angle between the fingers, radians (positive = clockwise on screen). */
  twist: number;
}

export function twoFinger(a0: Point, b0: Point, a1: Point, b1: Point): TwoFinger {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y),
    d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const ang0 = Math.atan2(b0.y - a0.y, b0.x - a0.x),
    ang1 = Math.atan2(b1.y - a1.y, b1.x - a1.x);
  let twist = ang1 - ang0;
  twist = Math.atan2(Math.sin(twist), Math.cos(twist));
  return { pinch: d0 > 1 && d1 > 1 ? Math.log(d1 / d0) : 0, twist };
}

/** Zoom steps (wheel notches, positive = out) for a pinch: one notch per ~12% change in distance. */
export const pinchToZoomSteps = (pinch: number): number => -pinch / Math.log(1.12);
