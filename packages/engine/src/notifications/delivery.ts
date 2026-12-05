import { EventEmitter, on } from 'node:events';
import type { NotificationEvent } from '@repo/contracts';
import { notificationQueueLimit, type NotificationOptions } from './options';

interface DeliveryPolicy {
  eligible: (event: NotificationEvent) => boolean;
  hold: (event: NotificationEvent) => boolean;
}

interface PendingNotification {
  notification: NotificationEvent;
  expiresAt: number;
  retryAt: number;
  offered: boolean;
}

export class NotificationDelivery {
  private readonly pending = new Map<string, PendingNotification>();
  private readonly changes = new EventEmitter<{ changed: [] }>();
  private readonly stopped = new AbortController();

  public constructor(
    private readonly options: Required<NotificationOptions>,
    private readonly policy: DeliveryPolicy,
    private readonly enabled: boolean,
  ) {}

  public enqueue(notification: NotificationEvent, delayMs = 0): void {
    if (!this.enabled || !this.policy.eligible(notification)) return;

    if (notification.kind === 'turn_ended')
      this.coalesceCompletion(notification.sessionId);
    this.trim();
    this.pending.set(notification.id, {
      notification,
      retryAt: this.options.now() + delayMs,
      expiresAt: this.options.now() + this.options.lifetimeMs,
      offered: false,
    });
    this.changes.emit('changed');
  }

  public acknowledge(id: string): boolean {
    return this.pending.delete(id);
  }

  private coalesceCompletion(sessionId: string): void {
    for (const [id, entry] of this.pending)
      if (
        !entry.offered &&
        entry.notification.kind === 'turn_ended' &&
        entry.notification.sessionId === sessionId
      )
        this.pending.delete(id);
  }

  public suppress(sessionId: string): void {
    for (const [id, entry] of this.pending)
      if (entry.notification.sessionId === sessionId) this.pending.delete(id);
  }

  public stop(): void {
    this.stopped.abort();
    this.pending.clear();
  }

  public async *events(signal: AbortSignal): AsyncGenerator<NotificationEvent> {
    const combined = AbortSignal.any([signal, this.stopped.signal]);
    const changes = on(this.changes, 'changed', { signal: combined });

    const timer = this.pulse();

    try {
      yield* this.due();

      while (!(await changes.next()).done) yield* this.due();
    } finally {
      clearInterval(timer);
      await changes.return?.();
    }
  }

  private pulse(): ReturnType<typeof setInterval> | undefined {
    if (!this.enabled) return undefined;

    return setInterval(
      () => this.changes.emit('changed'),
      this.options.retryMs,
    );
  }

  private *due(): IterableIterator<NotificationEvent> {
    for (const entry of this.pending.values()) {
      const notification = this.ready(entry);

      if (notification) yield notification;
    }
  }

  private ready(entry: PendingNotification): NotificationEvent | undefined {
    if (this.discarded(entry)) return undefined;

    if (
      entry.retryAt > this.options.now() ||
      this.policy.hold(entry.notification)
    )
      return undefined;
    entry.retryAt = this.options.now() + this.options.retryMs;
    entry.offered = true;

    return entry.notification;
  }

  private discarded(entry: PendingNotification): boolean {
    const discard =
      entry.expiresAt <= this.options.now() ||
      !this.policy.eligible(entry.notification);

    if (discard) this.pending.delete(entry.notification.id);

    return discard;
  }

  private trim(): void {
    if (this.pending.size < notificationQueueLimit) return;
    const first = this.pending.keys().next().value;

    if (first) this.pending.delete(first);
  }
}
