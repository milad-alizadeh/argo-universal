import type { SimulatorTouchPhase } from '@repo/contracts';

// Measured on Peach's engine 0.1.4231: its page draws 60 times a second, and only 30 and then 15 from 6 s after the last input.
const wakeEveryMs = 3_000;

// More frames than this in that time are a screen that moves; a still one sends one a second to each viewer.
const movingFrames = 20;

/*
 * Keeps a page drawing at full speed while someone watches a screen that moves, such as an animation or a video nobody touches.
 * `nudge` is called when it is due, never while a finger is down and never for a still screen.
 */
export class PageWake {
  private wokenAt = performance.now();
  private frames = 0;
  private pressed = false;

  public constructor(private readonly nudge: () => void) {}

  public touched(phase: SimulatorTouchPhase): void {
    this.pressed = phase !== 'up';
    this.restart();
  }

  public filmed(): void {
    this.frames += 1;

    if (performance.now() - this.wokenAt < wakeEveryMs) return;

    if (this.frames > movingFrames && !this.pressed) this.nudge();

    this.restart();
  }

  private restart(): void {
    this.wokenAt = performance.now();
    this.frames = 0;
  }
}
