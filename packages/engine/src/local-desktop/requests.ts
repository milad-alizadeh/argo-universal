import { Queue, type RpcConnection } from '../rpc';

export interface Receiver<Event> {
  connection: RpcConnection;
  signal: AbortSignal;
  send: (event: Event) => void;
}

// Only the desktop App on the Server Device can receive requests (ADR-0022).
export const isLocalDesktop = ({ identity, surface }: RpcConnection): boolean =>
  identity?.serverDevice === true && surface?.platform === 'desktop';

export class ConnectionRequests<Event> {
  private readonly receivers = new Set<Receiver<Event>>();
  private readonly arrivals = new Set<() => void>();
  private lastLeftAt: number | undefined;

  public constructor(
    private readonly accepts: (connection: RpcConnection) => boolean,
  ) {}

  public latest(
    matches: (connection: RpcConnection) => boolean = this.accepts,
  ): Receiver<Event> | undefined {
    return [...this.receivers].findLast(
      ({ connection, signal }) => !signal.aborted && matches(connection),
    );
  }

  // Every receiver still listening, oldest first.
  public live(): Receiver<Event>[] {
    return [...this.receivers].filter(({ signal }) => !signal.aborted);
  }

  // Resolves with the latest receiver. One that left within `milliseconds`, or that the caller saw drop, is waited for, because its App is likely reconnecting; with none seen lately it answers at once.
  public async wait(
    milliseconds: number,
    reconnecting = false,
  ): Promise<Receiver<Event> | undefined> {
    const present = this.latest();

    if (present) return present;

    if (!reconnecting && !this.leftWithin(milliseconds)) return undefined;
    await this.arrival(milliseconds);

    return this.latest();
  }

  private leftWithin(milliseconds: number): boolean {
    return (
      this.lastLeftAt !== undefined &&
      Date.now() - this.lastLeftAt <= milliseconds
    );
  }

  private async arrival(milliseconds: number): Promise<void> {
    const arrived = Promise.withResolvers<void>();
    const timer = setTimeout(arrived.resolve, milliseconds);

    this.arrivals.add(arrived.resolve);
    await arrived.promise;
    clearTimeout(timer);
    this.arrivals.delete(arrived.resolve);
  }

  public async *listen(
    connection: RpcConnection,
    signal: AbortSignal,
    ready: Event,
  ): AsyncGenerator<Event> {
    const queue = new Queue<Event>();
    const closed = new AbortController();

    const receiver = {
      connection,
      signal: AbortSignal.any([signal, connection.signal, closed.signal]),
      send: (event: Event): void => queue.push(event),
    };

    const admitted = this.admit(receiver);

    try {
      yield ready;
      yield* queue.items(receiver.signal);
    } finally {
      this.receivers.delete(receiver);

      if (admitted) this.lastLeftAt = Date.now();
      closed.abort();
    }
  }

  private admit(receiver: Receiver<Event>): boolean {
    if (!this.accepts(receiver.connection)) return false;
    this.receivers.add(receiver);

    for (const arrived of this.arrivals) arrived();

    return true;
  }
}

export class LocalDesktopRequests<Event> extends ConnectionRequests<Event> {
  public constructor() {
    super(isLocalDesktop);
  }
}
