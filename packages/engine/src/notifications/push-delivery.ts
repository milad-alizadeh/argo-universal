import { createHash } from 'node:crypto';
import {
  needsInputNotificationChannel,
  type NotificationEvent,
  turnCompletionsNotificationChannel,
} from '@repo/contracts';
import type { ExpoMessage, ExpoPush, PushTicket } from './expo-push';
import { notificationQueueLimit } from './options';
import type { PushRegistrations } from './push-registrations';

type BadgeUpdate = {
  kind: 'badge';
  token: string;
  count: number;
  occurredAt: number;
};

type PendingPush = {
  deviceId: string;
  event: NotificationEvent | BadgeUpdate;
  attempt: number;
  dueAt: number;
};

const dispatchDelayMs = 300;

const sendIntervalMs = 40;

const pushLifetimeMs = 60_000;

const speakingCheckMs = 150;

const sendAttempts = 3;

const millisecondsPerSecond = 1000;

const pushTtlSeconds = pushLifetimeMs / millisecondsPerSecond;

const receiptDelayMs = 900_000;

const receiptLimit = 256;

const badgeCollapseId = 'argo-session-badge';

const badgeKey = (deviceId: string): string =>
  JSON.stringify([deviceId, 'badge']);

const deliveryKey = (event: NotificationEvent): string =>
  event.kind === 'turn_ended' ? `${event.sessionId}:completion` : event.id;

function eventMessage(
  serverPublicKey: string,
  event: NotificationEvent,
  token: string,
): ExpoMessage {
  const eventKey = createHash('sha256')
    .update(`${event.serverId}:${deliveryKey(event)}`)
    .digest('base64url');

  const input = event.kind === 'input_requested';

  const data: NonNullable<ExpoMessage['data']> = {
    argoServerId: serverPublicKey,
    argoSessionId: event.sessionId,
    argoNotificationId: event.id,
  };

  if (input) data.argoRequestId = event.requestId;

  const message: ExpoMessage = {
    to: token,
    title: input ? 'Needs your input' : 'Session finished',
    channelId: input
      ? needsInputNotificationChannel
      : turnCompletionsNotificationChannel,
    collapseId: eventKey,
    tag: eventKey,
    threadId: `${event.serverId}:${event.sessionId}`,
    ttl: pushTtlSeconds,
    data,
  };

  if (input) message.sound = 'default';

  return message;
}

interface PushDeliveryInput {
  serverPublicKey: string;
  registrations: PushRegistrations;
  expo: Pick<ExpoPush, 'send' | 'receipt'>;
  log: (line: string) => void;
  eligible: (deviceId: string, event: NotificationEvent) => boolean;
  hold: (deviceId: string, event: NotificationEvent) => boolean;
  deliveryDelay: (deviceId: string, event: NotificationEvent) => number;
}

export class PushDelivery {
  private readonly pending = new Map<string, PendingPush>();
  private readonly badges = new Map<string, BadgeUpdate>();
  private readonly receipts = new Set<ReturnType<typeof setTimeout>>();
  private readonly stop = new AbortController();
  private timer?: ReturnType<typeof setTimeout>;
  private dispatching = false;
  private nextSend = 0;

  public constructor(private readonly input: PushDeliveryInput) {}

  public enqueue(event: NotificationEvent): void {
    for (const deviceId of this.input.registrations.list()) {
      if (!this.input.eligible(deviceId, event)) continue;
      const key = JSON.stringify([deviceId, 'alert', deliveryKey(event)]);
      const previous = this.pending.get(key);

      if (previous?.event.kind === event.kind && previous.event.id === event.id)
        continue;

      if (!previous) this.makeRoom();
      this.pending.set(key, {
        deviceId,
        event,
        attempt: 0,
        dueAt:
          Date.now() +
          Math.max(dispatchDelayMs, this.input.deliveryDelay(deviceId, event)),
      });
    }

    this.schedule();
  }

  public enqueueBadge(deviceId: string, token: string, count: number): void {
    const key = badgeKey(deviceId);
    const previous = this.badges.get(deviceId);

    if (previous?.token === token && previous.count === count) return;

    const event: BadgeUpdate = {
      kind: 'badge',
      token,
      count,
      occurredAt: Date.now(),
    };

    this.badges.set(deviceId, event);

    if (!this.pending.has(key)) this.makeRoom();
    this.pending.set(key, {
      deviceId,
      event,
      attempt: 0,
      dueAt: event.occurredAt + dispatchDelayMs,
    });
    this.schedule();
  }

  public cancelBadge(deviceId: string): void {
    this.badges.delete(deviceId);
    this.pending.delete(badgeKey(deviceId));
  }

  public suppress(deviceId: string, sessionId: string): void {
    for (const [key, delivery] of this.pending)
      if (
        delivery.deviceId === deviceId &&
        delivery.event.kind !== 'badge' &&
        delivery.event.sessionId === sessionId
      )
        this.pending.delete(key);
  }

  public close(): void {
    this.stop.abort();
    clearTimeout(this.timer);

    for (const receipt of this.receipts) clearTimeout(receipt);
    this.receipts.clear();
    this.pending.clear();
    this.badges.clear();
  }

  private makeRoom(): void {
    if (this.pending.size < notificationQueueLimit) return;
    const first = this.pending.keys().next().value;

    if (first !== undefined) this.pending.delete(first);
  }

  private schedule(): void {
    clearTimeout(this.timer);

    if (this.dispatching || this.stop.signal.aborted || this.pending.size === 0)
      return;

    const dueAt = Math.min(
      ...Array.from(this.pending.values(), (entry) => entry.dueAt),
    );

    this.timer = setTimeout(
      () => this.dispatch(),
      Math.max(dueAt, this.nextSend) - Date.now(),
    );
    this.timer.unref();
  }

  private dispatch(): void {
    const next = [...this.pending].find(
      ([, delivery]) => delivery.dueAt <= Date.now(),
    );

    if (!next) return this.schedule();
    const [key, delivery] = next;
    this.pending.delete(key);
    this.dispatching = true;

    void this.deliver(key, delivery)
      .catch(reportPushFailure)
      .finally(() => {
        this.dispatching = false;
        this.schedule();
      });
  }

  private async deliver(key: string, delivery: PendingPush): Promise<void> {
    const now = Date.now();

    if (
      this.stop.signal.aborted ||
      delivery.event.occurredAt + pushLifetimeMs <= now
    )
      return;

    const message = this.messageFor(delivery);

    if (!message || this.retainWhileSpeaking(key, delivery)) return;

    this.nextSend = now + sendIntervalMs;
    const ticket = await this.input.expo.send(message, this.stop.signal);

    if (this.stop.signal.aborted) return;

    await this.recordTicket(key, delivery, { token: message.to, ticket });
  }

  private retainWhileSpeaking(key: string, delivery: PendingPush): boolean {
    const { deviceId, event } = delivery;

    if (event.kind === 'badge' || !this.input.hold(deviceId, event))
      return false;

    this.pending.set(key, {
      ...delivery,
      dueAt: Math.min(
        Date.now() + speakingCheckMs,
        event.occurredAt + pushLifetimeMs,
      ),
    });

    return true;
  }

  private messageFor({
    deviceId,
    event,
  }: PendingPush): ExpoMessage | undefined {
    const registration = this.input.registrations.registration(deviceId);

    if (!registration) return undefined;

    if (event.kind !== 'badge')
      return this.input.eligible(deviceId, event)
        ? eventMessage(this.input.serverPublicKey, event, registration.token)
        : undefined;

    if (
      !registration.badgeEnabled ||
      registration.token !== event.token ||
      this.badges.get(deviceId) !== event
    )
      return undefined;

    return {
      to: registration.token,
      badge: event.count,
      collapseId: badgeCollapseId,
      ttl: pushTtlSeconds,
    };
  }

  private async recordTicket(
    key: string,
    delivery: PendingPush,
    { token, ticket }: { token: string; ticket: PushTicket },
  ): Promise<void> {
    const { deviceId, event } = delivery;

    if (ticket.kind === 'unregistered')
      return this.input.registrations.invalidate(deviceId, token);

    if (ticket.kind === 'retry') return this.retry(key, delivery);

    if (ticket.kind !== 'accepted') return;

    this.acceptTicket({
      receiptId: ticket.receiptId,
      deviceId,
      token,
      eventId: event.kind === 'badge' ? badgeCollapseId : event.id,
      attempt: 0,
    });
  }

  private acceptTicket(check: ReceiptCheck): void {
    this.input.log(
      `Expo accepted Session notification ${check.eventId} for Device ${check.deviceId}`,
    );
    this.checkReceipt(check);
  }

  private retry(key: string, delivery: PendingPush): void {
    const { attempt, deviceId, event } = delivery;

    if (attempt + 1 >= sendAttempts || this.pending.has(key)) return;

    if (event.kind === 'badge' && this.badges.get(deviceId) !== event) return;

    this.makeRoom();
    this.pending.set(key, {
      ...delivery,
      attempt: attempt + 1,
      dueAt: Date.now() + millisecondsPerSecond * 2 ** attempt,
    });
  }

  private checkReceipt(check: ReceiptCheck): void {
    if (this.receipts.size >= receiptLimit || this.stop.signal.aborted) return;

    const timer = setTimeout(() => {
      this.receipts.delete(timer);
      void this.readReceipt(check).catch(reportPushFailure);
    }, receiptDelayMs);

    timer.unref();
    this.receipts.add(timer);
  }

  private async readReceipt(check: ReceiptCheck): Promise<void> {
    const outcome = await this.input.expo.receipt(
      check.receiptId,
      this.stop.signal,
    );

    if (this.stop.signal.aborted) return;

    if (outcome === 'unregistered') {
      await this.input.registrations.invalidate(check.deviceId, check.token);
    } else if (
      (outcome === 'pending' || outcome === 'retry') &&
      check.attempt < 2
    ) {
      this.checkReceipt({ ...check, attempt: check.attempt + 1 });
    } else {
      this.input.log(
        `Expo receipt for Session notification ${check.eventId} on Device ${check.deviceId}: ${outcome}`,
      );
    }
  }
}

interface ReceiptCheck {
  receiptId: string;
  eventId: string;
  deviceId: string;
  token: string;
  attempt: number;
}

function reportPushFailure(): void {
  console.error('A Session push notification could not be processed');
}
