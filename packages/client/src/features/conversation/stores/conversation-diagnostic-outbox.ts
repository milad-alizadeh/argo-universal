import type { AppDiagnostic, ConversationDiagnostics } from '@repo/contracts';

type Record = ConversationDiagnostics['events'][number] & {
  conversationId: string;
};

const batchSize = 32;

const retained = 128;

// Coalesce bursts (connection + network-path + rtp) into one radio transmission instead of waking cellular repeatedly.
const batchDelayMs = 2_000;

// Keep the timeline during a disconnect, including when the Server ends the call before the App gets back.
export class ConversationDiagnosticOutbox {
  private pending: Record[] = [];
  private sending = false;
  private requestedWhileSending = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastNetworkPath = new Map<string, string>();

  public constructor(
    private readonly online: () => boolean,
    private readonly send: (input: ConversationDiagnostics) => Promise<void>,
  ) {}

  public record(
    conversationId: string,
    event: AppDiagnostic,
    at: number,
  ): void {
    if (event.kind === 'network-path') {
      if (this.lastNetworkPath.get(conversationId) === event.state) return;
      this.lastNetworkPath.set(conversationId, event.state);
    }

    this.pending.push({ conversationId, at, event });

    if (this.pending.length > retained) this.pending.shift();
    this.ready();
  }

  public ready = (): void => {
    if (this.sending) {
      this.requestedWhileSending = true;

      return;
    }

    if (this.timer !== undefined || !this.pending.length) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, batchDelayMs);
  };

  public stop = (): void => {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = [];
    this.requestedWhileSending = false;
    this.lastNetworkPath.clear();
  };

  private async flush(): Promise<void> {
    const first = this.pending[0];

    if (!first || !this.online()) return;
    this.sending = true;
    const delivered = await this.deliver(first.conversationId);
    this.sending = false;
    const flushAgain = delivered || this.requestedWhileSending;
    this.requestedWhileSending = false;

    if (flushAgain) this.ready();
  }

  private async deliver(conversationId: string): Promise<boolean> {
    const batch = this.pending
      .filter((row) => row.conversationId === conversationId)
      .slice(0, batchSize);

    try {
      await this.send({
        conversationId,
        events: batch.map(({ at, event }) => ({ at, event })),
      });
      const sent = new Set(batch);
      this.pending = this.pending.filter((row) => !sent.has(row));

      return true;
    } catch {
      // The next event or Connection opening can send the backlog again.
      return false;
    }
  }
}
