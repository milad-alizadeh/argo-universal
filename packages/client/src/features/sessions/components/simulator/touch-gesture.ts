import type { ScreenPoint } from './simulator-screen-props';

// A finger that moves less than this share of the screen taps; ADR-0070: the protocol has no live drag.
const tapSlop = 0.02;

const shortestSwipeMs = 100;

const longestSwipeMs = 1_000;

export type Gesture =
  | { kind: 'tap'; at: ScreenPoint }
  | { kind: 'swipe'; from: ScreenPoint; to: ScreenPoint; durationMs: number };

// A press and release become one tap or one canned swipe, since a live finger path cannot be sent.
export function gestureOf(
  from: ScreenPoint,
  to: ScreenPoint,
  elapsedMs: number,
): Gesture {
  const moved = Math.hypot(to.x - from.x, to.y - from.y);

  if (moved < tapSlop) return { kind: 'tap', at: to };

  return {
    kind: 'swipe',
    from,
    to,
    durationMs: Math.min(
      longestSwipeMs,
      Math.max(shortestSwipeMs, Math.round(elapsedMs)),
    ),
  };
}
