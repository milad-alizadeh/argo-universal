import { EventEmitter, on } from 'node:events';
import type { NotificationEvent } from '@repo/contracts';
import type { NotificationTransport } from './notification-queue';

/**
 * Carries Notifications over one App Connection's stream. It never takes an
 * offer itself: the App takes a Notification by acknowledging it, so the queue
 * offers it again until then.
 */
export class StreamTransport implements NotificationTransport {
  // Offers the stream has not yielded yet, one per Notification.
  private readonly unsent = new Map<string, NotificationEvent>();
  private readonly offers = new EventEmitter<{ offered: [] }>();

  public constructor(private readonly deviceId: string) {}

  public devices(): string[] {
    return [this.deviceId];
  }

  public offer({ event }: { event: NotificationEvent }): boolean {
    this.unsent.set(event.id, event);
    this.offers.emit('offered');

    return false;
  }

  public async *events(signal: AbortSignal): AsyncGenerator<NotificationEvent> {
    const offers = on(this.offers, 'offered', { signal });

    try {
      yield* this.drain();

      while (!(await offers.next()).done) yield* this.drain();
    } finally {
      await offers.return?.();
    }
  }

  private *drain(): IterableIterator<NotificationEvent> {
    for (const [id, event] of this.unsent) {
      this.unsent.delete(id);
      yield event;
    }
  }
}
