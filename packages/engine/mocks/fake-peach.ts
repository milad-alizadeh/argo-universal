import type {
  Peach,
  PeachFrame,
  PeachPage,
  PeachSim,
} from '../src/simulators/peach/peach-ports';

const size = { width: 786, height: 1704 };

type Hold = 'open' | 'close' | 'app';

// Peach with no browser behind it: every call is recorded and answered from memory.
export class FakePeach {
  // What the vendor CLI and the device's page were asked to do, in order.
  public readonly calls: string[] = [];
  // The simulators running now.
  public readonly running = new Set<string>();
  public installed = true;
  private opened = 0;
  private failure: string | undefined;
  // What the next call of each kind waits for.
  private readonly held = new Map<Hold, Promise<void>>();
  private readonly ends = new Map<string, () => void>();
  private readonly viewers = new Set<(byte: number) => void>();

  public readonly cli: Peach = {
    installed: () => this.installed,
    open: (signal) => this.open(signal),
    claim: async (sim) => this.record(`claim ${sim}`),
    home: async (sim) => this.record(`home ${sim}`),
    openApp: async (sim, metroPort) => {
      this.record(`app ${sim} ${metroPort}`);
      await this.wait('app');
    },
  };

  // Sends each viewer a frame.
  public show(byte: number): void {
    for (const viewer of this.viewers) viewer(byte);
  }

  // Ends every simulator the way a crashed browser does.
  public crash(): void {
    for (const end of this.ends.values()) end();
  }

  // Why the next open fails.
  public failOpen(reason: string): void {
    this.failure = reason;
  }

  // Holds the next call of its kind until the returned function is called.
  public hold(what: Hold): () => void {
    const { promise, resolve } = Promise.withResolvers<void>();

    this.held.set(what, promise);

    return resolve;
  }

  private record(call: string): void {
    this.calls.push(call);
  }

  private async wait(what: Hold): Promise<void> {
    const held = this.held.get(what);

    this.held.delete(what);
    await held;
  }

  private async open(signal: AbortSignal): Promise<PeachSim> {
    this.opened += 1;

    const number = this.opened;
    const sim = `sim-${number}`;

    signal.addEventListener('abort', () => this.record(`give up ${sim}`));
    await this.opening(sim);

    const closed = this.start(sim);

    return {
      sim,
      connect: async () => this.page(number, closed),
      closed,
      close: async () => {
        this.record(`close ${sim}`);
        await this.wait('close');
        this.ends.get(sim)?.();
      },
    };
  }

  private async opening(sim: string): Promise<void> {
    const { failure } = this;

    this.failure = undefined;
    this.record(`open ${sim}`);
    await this.wait('open');

    if (failure !== undefined) throw new Error(failure);
  }

  private start(sim: string): Promise<void> {
    const { promise, resolve } = Promise.withResolvers<void>();

    this.running.add(sim);
    this.ends.set(sim, () => {
      this.running.delete(sim);
      this.ends.delete(sim);
      resolve();
    });

    return promise;
  }

  private page(number: number, closed: Promise<void>): PeachPage {
    const left = Promise.withResolvers<void>();

    return {
      size,
      frames: (signal) => this.frames(signal),
      closed: Promise.race([closed, left.promise]),
      close: left.resolve,
      pointer: async (phase, { x, y }) =>
        this.record(`${phase} ${number} ${x},${y}`),
      type: async (text, stopped) => {
        await Promise.resolve();
        stopped?.throwIfAborted();
        this.record(`type ${number} ${text}`);
      },
    };
  }

  private async *frames(signal: AbortSignal): AsyncGenerator<PeachFrame> {
    for (let byte = 1; !signal.aborted;) {
      yield { ...size, keyframe: true, data: new Uint8Array([byte]) };

      const next = Promise.withResolvers<number>();

      this.viewers.add(next.resolve);
      byte = await next.promise;
      this.viewers.delete(next.resolve);
    }
  }
}
