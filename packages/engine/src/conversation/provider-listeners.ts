import type { ConversationProviderEvent } from './provider';

type Listener = (event: ConversationProviderEvent) => void;

// A listener can attach after a call has already emitted. Those events wait here until it does.
export class CallListeners {
  private readonly listeners = new Set<Listener>();
  private readonly backlog: ConversationProviderEvent[] = [];

  public listen(listener: Listener): () => void {
    this.listeners.add(listener);

    for (const event of this.backlog.splice(0)) listener(event);

    return () => this.listeners.delete(listener);
  }

  protected deliver(event: ConversationProviderEvent): void {
    if (this.listeners.size === 0) this.backlog.push(event);

    for (const listener of this.listeners) listener(event);
  }
}
