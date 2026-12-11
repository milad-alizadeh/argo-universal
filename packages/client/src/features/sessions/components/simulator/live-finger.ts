import type { ScreenPoint, ScreenTouch } from './simulator-screen-props';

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

/*
 * Sends touches one at a time and in order, since the Server runs calls side by side and a move must never pass its press.
 * While one is on its way, only the newest move waits behind it, so a slow link drops stale moves and never builds a backlog.
 */
export function inOrder(
  send: (touch: ScreenTouch) => Promise<void>,
): (touch: ScreenTouch) => void {
  const waiting: ScreenTouch[] = [];
  let sending = false;

  const next = (): void => {
    if (sending) return;

    const touch = waiting.shift();

    if (!touch) return;

    sending = true;
    void send(touch)
      .catch(() => {})
      .finally(() => {
        sending = false;
        next();
      });
  };

  return (touch) => {
    if (touch.phase === 'move' && waiting.at(-1)?.phase === 'move')
      waiting.pop();

    waiting.push(touch);
    next();
  };
}
