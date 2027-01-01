import { setTimeout } from 'node:timers/promises';
import type { SimulatorTouchPhase } from '@repo/contracts';
import { liveTouch, type TouchInput } from '../live-touch';
import type {
  DeviceConnection,
  DeviceFrame,
  DevicePoint,
} from '../simulator-ports';
import { refusal } from '../simulator-state';
import type { Peach, PeachPage, PeachSim } from './peach-ports';

const tapMs = 60;

const moveEveryMs = 16;

// A path presses at its first point, lifts at its last and moves in between.
const phaseAt = (step: number, steps: number): SimulatorTouchPhase => {
  if (step === 0) return 'down';

  return step === steps - 1 ? 'up' : 'move';
};

const between = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

// One finger on the page, its phases sent in order: a press waits for the lift before it.
function finger(page: PeachPage): TouchInput {
  let last: Promise<void> = Promise.resolve();

  const then = (
    phase: SimulatorTouchPhase,
    point: DevicePoint,
  ): Promise<void> => {
    // A press starts afresh after a lost touch; the lift reports one, so a move that failed before it is not reported twice.
    last = (phase === 'down' ? last.catch(() => {}) : last).then(() =>
      page.pointer(phase, point),
    );
    last.catch(() => {});

    return last;
  };

  return liveTouch((start) => {
    void then('down', start);

    return {
      move: (point) => void then('move', point),
      up: (point) => then('up', point),
    };
  });
}

interface LinkParts {
  cli: Peach;
  sim: string;
  page: PeachPage;
}

/*
 * A link to one Peach simulator, with the shape idb's link has (ADR-0070): video, the finger and the keyboard through its page,
 * and Home through the CLI.
 */
class PeachLink implements DeviceConnection {
  public readonly size: DeviceConnection['size'];
  public readonly closed: Promise<void>;
  public readonly touch: TouchInput;
  // Ends the gesture or typing under way when the person takes input.
  private input = new AbortController();

  public constructor(private readonly parts: LinkParts) {
    const { page } = parts;

    this.size = { ...page.size };
    this.touch = finger(page);
    this.closed = page.closed;
  }

  public async *frames(signal: AbortSignal): AsyncGenerator<DeviceFrame> {
    for await (const { width, height, ...frame } of this.parts.page.frames(
      signal,
    )) {
      Object.assign(this.size, { width, height });
      yield frame;
    }
  }

  public tap(point: DevicePoint): Promise<void> {
    return this.drag([point, point], tapMs);
  }

  public swipe(
    from: DevicePoint,
    to: DevicePoint,
    durationMs: number,
  ): Promise<void> {
    const steps = Math.max(1, Math.round(durationMs / moveEveryMs));

    return this.drag(
      Array.from({ length: steps + 1 }, (_, step) => ({
        x: between(from.x, to.x, step / steps),
        y: between(from.y, to.y, step / steps),
      })),
      durationMs / steps,
    );
  }

  public type(text: string): Promise<void> {
    return this.parts.page.type(text, this.input.signal);
  }

  public home(): Promise<void> {
    return this.parts.cli.home(this.parts.sim);
  }

  // The finger lifts at once, so the person's press starts clean.
  public interrupt(): void {
    this.input.abort(
      refusal('The person took the Simulator’s input before this finished.'),
    );
    this.input = new AbortController();
  }

  public close(): void {
    this.parts.page.close();
  }

  private async drag(path: DevicePoint[], stepMs: number): Promise<void> {
    const { signal } = this.input;
    let at = path[0];

    const lift = (): void => {
      if (at) void this.touch('up', at).catch(() => {});
    };

    signal.addEventListener('abort', lift, { once: true });

    for (const [step, point] of path.entries()) {
      if (step > 0) await setTimeout(stepMs);

      signal.throwIfAborted();
      at = point;
      await this.touch(phaseAt(step, path.length), point);
    }

    signal.removeEventListener('abort', lift);
  }
}

export async function connectPeach(
  cli: Peach,
  { sim, connect }: PeachSim,
): Promise<DeviceConnection> {
  await cli.claim(sim);

  return new PeachLink({ cli, sim, page: await connect() });
}
