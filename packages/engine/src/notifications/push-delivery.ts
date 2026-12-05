import { createHash } from 'node:crypto';
import {
  needsInputNotificationChannel,
  type NotificationEvent,
  turnCompletionsNotificationChannel,
} from '@repo/contracts';
import type { ExpoPush, OutboxMessage } from './expo-push';
import { notificationQueueLimit, pushLifetimeMs } from './options';
import type { PushRegistrations } from './push-registrations';
import { schedulePush } from './push-timer';

type PendingAlert = {
  deviceId: string;
  event: NotificationEvent;
  dueAt: number;
};

const dispatchDelayMs = 300;

const speakingCheckMs = 150;

const deliveryKey = (event: NotificationEvent): string =>
  event.kind === 'turn_ended' ? `${event.sessionId}:completion` : event.id;

function eventMessage(
  serverPublicKey: string,
  event: NotificationEvent,
  token: string,
): OutboxMessage {
  const eventKey = createHash('sha256')
    .update(`${event.serverId}:${deliveryKey(event)}`)
    .digest('base64url');

  const input = event.kind === 'input_requested';

  const data: NonNullable<OutboxMessage['data']> = {
    argoServerId: serverPublicKey,
    argoSessionId: event.sessionId,
    argoNotificationId: event.id,
  };

  if (input) data.argoRequestId = event.requestId;

  const message: OutboxMessage = {
    to: token,
    title: input ? 'Needs your input' : 'Session finished',
    channelId: input
      ? needsInputNotificationChannel
      : turnCompletionsNotificationChannel,
    collapseId: eventKey,
    tag: eventKey,
    threadId: `${event.serverId}:${event.sessionId}`,
    data,
  };

  if (input) message.sound = 'default';

  return message;
}

interface PushDeliveryInput {
  serverPublicKey: string;
  registrations: Pick<PushRegistrations, 'list' | 'registration'>;
  outbox: ExpoPush;
  eligible: (deviceId: string, event: NotificationEvent) => boolean;
  hold: (deviceId: string, event: NotificationEvent) => boolean;
  deliveryDelay: (deviceId: string, event: NotificationEvent) => number;
}

/**
 * Decides when a Session notification becomes a phone alert: after its
 * delivery delay, never while its Read-out plays, and only while it stays
 * eligible. The Expo outbox sends it.
 */
export class PushDelivery {
  private readonly pending = new Map<string, PendingAlert>();
  private cancelRelease?: () => void;
  private closed = false;

  public constructor(private readonly input: PushDeliveryInput) {}

  public enqueue(event: NotificationEvent): void {
    for (const deviceId of this.input.registrations.list()) {
      if (!this.input.eligible(deviceId, event)) continue;
      const key = alertKey(deviceId, event);
      const previous = this.pending.get(key);

      if (previous?.event.kind === event.kind && previous.event.id === event.id)
        continue;

      if (!previous) this.makeRoom();
      this.pending.set(key, {
        deviceId,
        event,
        dueAt:
          Date.now() +
          Math.max(dispatchDelayMs, this.input.deliveryDelay(deviceId, event)),
      });
    }

    this.schedule();
  }

  public suppress(deviceId: string, sessionId: string): void {
    for (const [key, alert] of this.pending)
      if (alert.deviceId === deviceId && alert.event.sessionId === sessionId)
        this.pending.delete(key);
  }

  public close(): void {
    this.closed = true;
    this.cancelRelease?.();
    this.pending.clear();
  }

  private makeRoom(): void {
    if (this.pending.size < notificationQueueLimit) return;
    const first = this.pending.keys().next().value;

    if (first !== undefined) this.pending.delete(first);
  }

  private schedule(): void {
    this.cancelRelease?.();

    if (this.closed || this.pending.size === 0) return;

    const dueAt = Math.min(
      ...Array.from(this.pending.values(), (alert) => alert.dueAt),
    );

    this.cancelRelease = schedulePush(() => this.release(), dueAt - Date.now());
  }

  private release(): void {
    const now = Date.now();

    for (const [key, alert] of this.pending)
      if (alert.dueAt <= now) this.releaseAlert(key, alert);

    this.schedule();
  }

  private releaseAlert(key: string, alert: PendingAlert): void {
    this.pending.delete(key);
    this.input.outbox.send(key, {
      deviceId: alert.deviceId,
      message: () => this.message(key, alert),
      until: alert.event.occurredAt + pushLifetimeMs,
    });
  }

  /** Read before every Expo attempt, so a retry rechecks the alert too. */
  private message(key: string, alert: PendingAlert): OutboxMessage | undefined {
    const { deviceId, event } = alert;
    const registration = this.input.registrations.registration(deviceId);

    if (!registration || !this.input.eligible(deviceId, event))
      return undefined;

    if (this.input.hold(deviceId, event)) return this.retain(key, alert);

    return eventMessage(this.input.serverPublicKey, event, registration.token);
  }

  // Check again shortly while the matching Read-out plays on this Device.
  private retain(key: string, alert: PendingAlert): undefined {
    if (this.closed || this.pending.has(key)) return undefined;
    this.pending.set(key, {
      ...alert,
      dueAt: Math.min(
        Date.now() + speakingCheckMs,
        alert.event.occurredAt + pushLifetimeMs,
      ),
    });
    this.schedule();

    return undefined;
  }
}

const alertKey = (deviceId: string, event: NotificationEvent): string =>
  `alert:${deviceId}:${deliveryKey(event)}`;
