import { EventEmitter, on } from 'node:events';
import type {
  NotificationEvent,
  NotificationStreamEvent,
  NotificationTest,
} from '@repo/contracts';
import type { NotificationTransport } from './notification-queue';

export type StreamItem = Exclude<NotificationStreamEvent, { type: 'ready' }>;

/**
 * Carries Notifications over one App Connection's stream. It never takes an
 * offer itself: the App takes a Notification by acknowledging it, so the queue
 * offers it again until then.
 */
export class StreamTransport implements NotificationTransport {
  // Offers the stream has not yielded yet, one per Notification.
  private readonly unsent = new Map<string, StreamItem>();
  private readonly offers = new EventEmitter<{ offered: [] }>();

  public constructor(private readonly deviceId: string) {}

  public devices(): string[] {
    return [this.deviceId];
  }

  public offer({ event }: { event: NotificationEvent }): boolean {
    this.enqueue(event.id, { type: 'notification', notification: event });

    return false;
  }

  /** Sends a diagnostic alert once; the App answers it through the same acknowledgement. */
  public test(test: NotificationTest): void {
    this.enqueue(test.id, { type: 'test', test });
  }

  public async *events(signal: AbortSignal): AsyncGenerator<StreamItem> {
    const offers = on(this.offers, 'offered', { signal });

    try {
      yield* this.drain();

      while (!(await offers.next()).done) yield* this.drain();
    } finally {
      await offers.return?.();
    }
  }

  private enqueue(id: string, item: StreamItem): void {
    this.unsent.set(id, item);
    this.offers.emit('offered');
  }

  private *drain(): IterableIterator<StreamItem> {
    for (const [id, item] of this.unsent) {
      this.unsent.delete(id);
      yield item;
    }
  }
}
