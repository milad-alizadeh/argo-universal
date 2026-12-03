import type { AppDiagnostic, ConversationDiagnostics } from '@repo/contracts';

type Record = ConversationDiagnostics['events'][number] & {
  conversationId: string;
};
const batchSize = 32;
const retained = 128;

// Keep the timeline during a disconnect, including when the Server ends the call before the App gets back.
export class ConversationDiagnosticOutbox {
  private pending: Record[] = [];
  private sending = false;
  private requestedWhileSending = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  public constructor(
    private readonly online: () => boolean,
    private readonly send: (input: ConversationDiagnostics) => Promise<unknown>,
  ) {}

  public record(
    conversationId: string,
    event: AppDiagnostic,
    at: number,
  ): void {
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
    }, 150);
  };

  public stop = (): void => {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = [];
    this.requestedWhileSending = false;
  };

  private async flush(): Promise<void> {
    const first = this.pending[0];
    if (!first || !this.online()) return;
    const { conversationId } = first;
    const batch = this.pending
      .filter((row) => row.conversationId === conversationId)
      .slice(0, batchSize);
    this.sending = true;
    let delivered = false;
    try {
      await this.send({
        conversationId,
        events: batch.map(({ at, event }) => ({ at, event })),
      });
      const sent = new Set(batch);
      this.pending = this.pending.filter((row) => !sent.has(row));
      delivered = true;
    } catch {
      // The next event or Connection opening can send the backlog again.
      return;
    } finally {
      this.sending = false;
      const flushAgain = delivered || this.requestedWhileSending;
      this.requestedWhileSending = false;
      if (flushAgain) this.ready();
    }
  }
}
