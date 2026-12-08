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
class Finger {
  private held: Held | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;

  public constructor(
    private readonly down: (point: DevicePoint) => HeldTouch,
    private readonly idleMs: number,
  ) {}

  public send(phase: SimulatorTouchPhase, point: DevicePoint): Promise<void> {
    if (phase === 'down') return this.press(point);

    if (phase === 'up') return this.lift(point);

    this.move(point);

    return Promise.resolve();
  }

  private press(point: DevicePoint): Promise<void> {
    const before = this.held ? this.lift(this.held.at) : Promise.resolve();

    this.held = { touch: this.down(point), at: point };
    this.watch();

    return before;
  }

  private move(point: DevicePoint): void {
    if (!this.held) return;

    this.held.touch.move(point);
    this.held.at = point;
    this.watch();
  }

  private lift(point: DevicePoint): Promise<void> {
    clearTimeout(this.idle);

    const touch = this.held?.touch;

    this.held = undefined;

    return touch ? touch.up(point) : Promise.resolve();
  }

  private watch(): void {
    clearTimeout(this.idle);

    const at = this.held?.at;

    this.idle = setTimeout(() => {
      if (at) void this.lift(at).catch(() => {});
    }, this.idleMs);
    this.idle.unref?.();
  }
}

export function liveTouch(
  down: (point: DevicePoint) => HeldTouch,
  idleMs = idleLiftMs,
): TouchInput {
  const finger = new Finger(down, idleMs);

  return (phase, point) => finger.send(phase, point);
}
