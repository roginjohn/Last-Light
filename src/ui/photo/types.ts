/** Photo mode's looks (B54); the same ids as the render side's grades. */
export type PhotoLook = 'none' | 'film' | 'mono' | 'warm' | 'cold' | 'night';

/** What the photo panel shows (mockup 21). Sliders run 0..1; the hour 0..24. */
export interface PhotoView {
  free: boolean;
  zoom: number;
  tilt: number;
  dof: number;
  look: PhotoLook;
  hour: number;
  hide: boolean;
  pose: string;
  poses: readonly { id: string; name: string }[];
  frame: boolean;
  grid: boolean;
  /** The world is paused behind photo mode (not at night with Night pause off). */
  paused: boolean;
  /** The last shot's file name, '' before one; `failed` when the browser refused to make it. */
  saved: string;
  failed: boolean;
}

export type PhotoChange = Partial<Pick<PhotoView, 'free' | 'zoom' | 'tilt' | 'dof' | 'look' | 'hour' | 'hide' | 'pose' | 'frame' | 'grid'>>;

export interface PhotoActions {
  /** Opens photo mode (P, or the pause menu's button). */
  open(): void;
  set(change: PhotoChange): void;
  /** Takes the shot: a PNG download. */
  capture(): void;
  close(): void;
}
