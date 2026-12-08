import type { SimulatorTouchPhase } from '@repo/contracts';
import type { ScreenPoint } from './simulator-screen-props';

// One phase of a finger's live path, sent to the device as it happens (ADR-0070, live touch).
export interface ScreenTouch {
  phase: SimulatorTouchPhase;
  point: ScreenPoint;
}

const samePoint = (a: ScreenPoint, b: ScreenPoint): boolean =>
  a.x === b.x && a.y === b.y;

/*
 * A pointer over the picture as one finger on the device: a press puts it down, each move while pressed moves it, a release
 * or cancel lifts it. A pointer that only hovers sends nothing, and a held finger sends no move until it moves.
 */
export class LiveFinger {
  private at: ScreenPoint | undefined;

  public press(point: ScreenPoint): ScreenTouch {
    this.at = point;

    return { phase: 'down', point };
  }

  public move(point: ScreenPoint): ScreenTouch | undefined {
    if (!this.at || samePoint(this.at, point)) return undefined;

    this.at = point;

    return { phase: 'move', point };
  }

  public release(point: ScreenPoint): ScreenTouch | undefined {
    if (!this.at) return undefined;

    this.at = undefined;

    return { phase: 'up', point };
  }

  public cancel(): ScreenTouch | undefined {
    return this.at ? this.release(this.at) : undefined;
  }
}
