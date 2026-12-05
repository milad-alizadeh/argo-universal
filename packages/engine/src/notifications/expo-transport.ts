import { createHash } from 'node:crypto';
import {
  needsInputNotificationChannel,
  type NotificationEvent,
  turnCompletionsNotificationChannel,
} from '@repo/contracts';
import type { ExpoPush, OutboxMessage } from './expo-push';
import type {
  NotificationTransport,
  QueuedNotification,
} from './notification-queue';
import type { PushRegistrations } from './push-registrations';

// Let a burst settle before the first send.
const dispatchDelayMs = 300;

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

interface ExpoTransportInput {
  serverPublicKey: string;
  registrations: Pick<PushRegistrations, 'list' | 'registration'>;
  outbox: ExpoPush;
}

/**
 * Carries Notifications to opted-in phones through the Expo outbox. The outbox
 * builds each message just before it sends, retries included, and claims the
 * Notification from the queue each time.
 */
export class ExpoTransport implements NotificationTransport {
  public constructor(private readonly input: ExpoTransportInput) {}

  public devices(): string[] {
    return this.input.registrations.list();
  }

  public offer(notification: QueuedNotification): boolean {
    const { deviceId, event } = notification;

    this.input.outbox.send(`alert:${deviceId}:${deliveryKey(event)}`, {
      deviceId,
      message: () => this.message(notification),
      notBefore: event.occurredAt + dispatchDelayMs,
      until: notification.expiresAt,
    });

    return true;
  }

  private message({
    deviceId,
    event,
    claim,
  }: QueuedNotification): OutboxMessage | undefined {
    const registration = this.input.registrations.registration(deviceId);

    if (!registration || !claim()) return undefined;

    return eventMessage(this.input.serverPublicKey, event, registration.token);
  }
}
