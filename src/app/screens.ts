/**
 * Screen stack (BUILD_PLAN.md §5.17): game, pause, inventory, map… The top screen owns input.
 * Screens that pause the simulation stop the clock while they are on top.
 */
export interface Screen {
  id: string;
  pausesSim: boolean;
  onEnter?(): void;
  onExit?(): void;
}

export class ScreenStack {
  private readonly stack: Screen[] = [];

  constructor(private readonly onChange: (top: Screen | undefined) => void = () => {}) {}

  push(screen: Screen): void {
    if (this.has(screen.id)) return;
    this.stack.push(screen);
    screen.onEnter?.();
    this.onChange(this.top);
  }

  pop(): Screen | undefined {
    const s = this.stack.pop();
    s?.onExit?.();
    if (s) this.onChange(this.top);
    return s;
  }

  /** Pushes the screen if absent, otherwise pops back to below it. */
  toggle(screen: Screen): void {
    if (!this.has(screen.id)) return this.push(screen);
    while (this.top && this.top.id !== screen.id) this.pop();
    this.pop();
  }

  /** Takes a screen out wherever it is, leaving the ones above it (B54: photo mode under a dawn report). */
  remove(id: string): void {
    const i = this.stack.findIndex((s) => s.id === id);
    if (i < 0) return;
    const [s] = this.stack.splice(i, 1);
    s?.onExit?.();
    this.onChange(this.top);
  }

  has(id: string): boolean {
    return this.stack.some((s) => s.id === id);
  }

  get top(): Screen | undefined {
    return this.stack[this.stack.length - 1];
  }

  /** True when any screen in the stack pauses the simulation. */
  get simPaused(): boolean {
    return this.stack.some((s) => s.pausesSim);
  }
}
