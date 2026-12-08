import type { SimulatorTouchPhase } from '@repo/contracts';
import type { HeldTouch } from './idb-client';
import type { DevicePoint } from './simulator-ports';

// A finger left down this long with nothing new is lifted, so a viewer lost mid-drag never keeps the device's input.
const idleLiftMs = 15_000;

export type TouchInput = (
  phase: SimulatorTouchPhase,
  point: DevicePoint,
) => Promise<void>;

interface Held {
  touch: HeldTouch;
  at: DevicePoint;
}

/*
 * One finger on a device, moved live: down opens the touch, each move reaches the device as it comes, up lifts it. A move
 * or up with no finger down is dropped, as one that arrives after its touch ended is, and a new press lifts a finger left
 * down where it last was.
 */
export function liveTouch(
  down: (point: DevicePoint) => HeldTouch,
  idleMs = idleLiftMs,
): TouchInput {
  let held: Held | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;

  const lift = (point: DevicePoint): Promise<void> => {
    clearTimeout(idle);

    const touch = held?.touch;

    held = undefined;

    return touch ? touch.up(point) : Promise.resolve();
  };

  const watch = (finger: Held): void => {
    clearTimeout(idle);
    idle = setTimeout(() => void lift(finger.at).catch(() => {}), idleMs);
    idle.unref?.();
  };

  return (phase, point) => {
    if (phase === 'down') {
      const before = held ? lift(held.at) : Promise.resolve();

      held = { touch: down(point), at: point };
      watch(held);

      return before;
    }

    if (!held) return Promise.resolve();

    if (phase === 'up') return lift(point);

    held.touch.move(point);
    held.at = point;
    watch(held);

    return Promise.resolve();
  };
}
