import type { Database } from '@repo/db';
import type { WriterActorRef } from '../../storage';
import { recoverArchivedCheckouts } from './archive-operations';

const hourMs = 3_600_000;

// A Session's own cleanup runs just after its Undo window; the sweep leaves it that long and more.
const settleMs = 600_000;

export type CheckoutRecovery = typeof recoverArchivedCheckouts;

type SweepInput = {
  database: Database;
  writer?: WriterActorRef;
  everyMs?: number;
  now?: () => number;
  // The removal itself; a test slows it down.
  recover?: CheckoutRecovery;
};

/*
 * Retries the Checkouts of archived Sessions that an earlier cleanup kept (#3127): work committed since, a Run that held
 * files, or a removal Git could not finish. The restart pass (`start`) runs the same cleanup once, in the background.
 */
export class ArchivedCheckoutSweep {
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly stopping = new AbortController();
  private running: Promise<void> | undefined;

  public constructor(private readonly input: SweepInput) {
    this.timer = setInterval(() => void this.sweep(), input.everyMs ?? hourMs);
  }

  /*
   * The restart pass: it runs behind the listener, so a backlog of archived Checkouts delays no Session or App. Unlike the
   * hourly sweep it also takes archives still inside the settle window, as a restart interrupted their own cleanup.
   */
  public start(): void {
    void this.sweep({ settle: false });
  }

  public sweep({ settle = true } = {}): Promise<void> {
    this.running ??= this.run(settle).finally(() => {
      this.running = undefined;
    });

    return this.running;
  }

  private async run(settle: boolean): Promise<void> {
    const {
      database,
      writer,
      now = Date.now,
      recover = recoverArchivedCheckouts,
    } = this.input;

    const { signal } = this.stopping;

    try {
      await recover(database, {
        archivedBefore: settle ? now() - settleMs : undefined,
        writer,
        signal,
      });
    } catch (error) {
      console.error('Archived Checkout sweep failed', error);
    }
  }

  public async close(): Promise<void> {
    clearInterval(this.timer);
    this.stopping.abort();
    await this.running;
  }
}
