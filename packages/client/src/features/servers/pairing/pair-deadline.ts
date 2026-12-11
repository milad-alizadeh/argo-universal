import { pairingAnswerLifetimeMs } from '@repo/contracts';

const connectTimeoutMs = 15_000;

// Connect and owner approval have separate deadlines. Leaving the page cancels both.
export class PairDeadline {
  private timer: ReturnType<typeof setTimeout>;

  public constructor(
    signal: AbortSignal,
    private readonly onTimeout: (message: string) => void,
  ) {
    this.timer = setTimeout(
      () => onTimeout('The connection timed out.'),
      connectTimeoutMs,
    );
    signal.addEventListener('abort', this.stop, { once: true });
  }

  public waitForOwner(): void {
    this.stop();
    this.timer = setTimeout(
      () => this.onTimeout('The other computer did not answer.'),
      pairingAnswerLifetimeMs + connectTimeoutMs,
    );
  }

  public readonly stop = (): void => clearTimeout(this.timer);
}
