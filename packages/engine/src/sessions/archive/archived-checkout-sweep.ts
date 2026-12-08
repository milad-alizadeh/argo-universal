import type { Database } from '@repo/db';
import type { WriterActorRef } from '../../storage';
import { recoverArchivedCheckouts } from './archive-operations';

const hourMs = 3_600_000;

// A Session's own cleanup runs just after its Undo window; the sweep leaves it that long and more.
const settleMs = 600_000;

type SweepInput = {
  database: Database;
  writer?: WriterActorRef;
  everyMs?: number;
  now?: () => number;
};

/*
 * Retries the Checkouts of archived Sessions that an earlier cleanup kept (#3127): work committed since, a Run that held
 * files, or a removal Git could not finish. Startup runs the same cleanup once.
 */
export class ArchivedCheckoutSweep {
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly stopping = new AbortController();
  private running: Promise<void> | undefined;

  public constructor(private readonly input: SweepInput) {
    this.timer = setInterval(() => void this.sweep(), input.everyMs ?? hourMs);
  }

  public sweep(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = undefined;
    });

    return this.running;
  }

  private async run(): Promise<void> {
    const { database, writer, now = Date.now } = this.input;
    const { signal } = this.stopping;

    try {
      await recoverArchivedCheckouts(database, {
        archivedBefore: now() - settleMs,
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
