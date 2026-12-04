import type { AgentAuthTerminalFrame } from '@repo/contracts';

// The DOM reader waits here between streamed frames. Keeping the cut at its cursor lets a new WebView replay the output.
export class TerminalOutput {
  private output = '';
  private closed = false;
  private stopped = false;
  private failed = false;
  private changed = Promise.withResolvers<void>();

  public cursor(): number {
    return this.output.length;
  }

  public start(): void {
    this.stopped = false;
  }

  public receive(frame: AgentAuthTerminalFrame): void {
    const unread = frame.cursor - this.output.length;

    if (unread > frame.output.length) {
      this.fail();

      return;
    }

    if (unread > 0) this.output += frame.output.slice(-unread);
    this.closed = frame.closed === true;
    this.wake();
  }

  public fail(): void {
    this.failed = true;
    this.wake();
  }

  public stop(): void {
    this.stopped = true;
    this.wake();
  }

  public async read(cursor: number): Promise<AgentAuthTerminalFrame | null> {
    while (!this.stopped) {
      if (this.failed) throw new Error('Terminal output is unavailable');

      if (cursor < this.output.length || this.closed)
        return {
          cursor: this.output.length,
          output: this.output.slice(cursor),
          closed: this.closed,
        };

      await this.changed.promise;
    }

    return null;
  }

  private wake(): void {
    this.changed.resolve();
    this.changed = Promise.withResolvers<void>();
  }
}
