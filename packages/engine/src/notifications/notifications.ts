import type {
  NotificationStreamEvent,
  NotificationEvent,
} from '@repo/contracts';
import type { RpcConnection } from '../rpc';
import { hasUnreadTurnResult, type Sessions } from '../sessions';
import { NotificationAttention } from './attention';
import { NotificationDelivery } from './delivery';
import { ExpoPush } from './expo-push';
import { type NotificationFact, notificationId } from './facts';
import { inputRequestKey, pendingNotificationInputs } from './input-source';
import {
  type NotificationOptions,
  notificationOptions,
  recentNotificationLimit,
} from './options';
import { PushDelivery } from './push-delivery';
import { PushRegistrations } from './push-registrations';
import {
  NotificationReadOuts,
  notificationDevice,
  type NotificationReadOutSource,
} from './read-outs';
import { SessionBadgeUpdates } from './session-badges';
import {
  NotificationSourcesObserver,
  type NotificationSources,
} from './sources';

interface Destination {
  connection: RpcConnection;
  deviceId: string;
  delivery: NotificationDelivery;
  disconnect: () => void;
}

export interface NotificationsInput extends NotificationSources {
  serverId: string;
  serverPublicKey: string;
  conversation?: NotificationReadOutSource;
  logNotification: (message: string) => void;
  notificationOptions?: NotificationOptions;
}

export class Notifications {
  private readonly destinations = new Map<string, Destination>();
  private readonly recent = new Set<string>();
  private readonly options: Required<NotificationOptions>;
  private readonly attention: NotificationAttention;
  private readonly outbox: ExpoPush;
  private readonly push: PushDelivery;
  private readonly registrations: PushRegistrations;
  private readonly readOuts: NotificationReadOuts;
  private readonly stopSources: () => void;
  private badges?: SessionBadgeUpdates;

  public constructor(private readonly input: NotificationsInput) {
    this.options = notificationOptions(input.notificationOptions);
    this.readOuts = new NotificationReadOuts(input.conversation);
    this.attention = new NotificationAttention(
      this.options.attentionLeaseMs,
      this.options.now,
    );
    this.registrations = new PushRegistrations(
      input.database,
      input.databaseWriter,
    );
    this.outbox = new ExpoPush({
      registrations: this.registrations,
      log: input.logNotification,
    });
    this.push = new PushDelivery({
      serverPublicKey: input.serverPublicKey,
      registrations: this.registrations,
      outbox: this.outbox,
      eligible: (deviceId, event): boolean => this.eligible(deviceId, event),
      hold: (deviceId, event): boolean => this.isSpeaking(deviceId, event),
      deliveryDelay: (deviceId, event): number =>
        this.deliveryDelay(deviceId, event),
    });
    this.stopSources = new NotificationSourcesObserver(input, (fact) =>
      this.publish(fact),
    ).start();
  }

  public report(connection: RpcConnection, sessionId: string | null): boolean {
    const destination = this.destinations.get(connection.id);

    if (!destination) return false;
    this.attention.report(connection.id, destination.deviceId, sessionId);

    if (sessionId) this.suppress(destination.deviceId, sessionId);

    return true;
  }

  public setPushRegistration(
    deviceId: string,
    token: string | null,
    badgeEnabled: boolean,
  ): Promise<void> {
    return this.registrations.set(deviceId, token, badgeEnabled);
  }

  public observeSessionBadges(counts: Sessions['counts']): void {
    this.badges = new SessionBadgeUpdates(
      counts,
      this.registrations,
      this.outbox,
    );
  }

  public acknowledge(connection: RpcConnection, id: string): boolean {
    return (
      this.destinations.get(connection.id)?.delivery.acknowledge(id) ?? false
    );
  }

  public async *events(
    connection: RpcConnection,
    deliver: boolean,
    signal: AbortSignal,
  ): AsyncGenerator<NotificationStreamEvent> {
    const destination = this.connect(connection, deliver);
    const combined = AbortSignal.any([signal, connection.signal]);

    try {
      yield this.ready();

      for await (const notification of destination.delivery.events(combined))
        yield { type: 'notification', notification };
    } finally {
      this.disconnect(destination);
    }
  }

  private ready(): Extract<NotificationStreamEvent, { type: 'ready' }> {
    return {
      type: 'ready',
      serverId: this.input.serverId,
      heartbeatMs: Math.max(1, Math.floor(this.options.attentionLeaseMs / 2)),
    };
  }

  public close(): void {
    this.stopSources();
    this.badges?.close();
    this.push.close();
    this.outbox.close();
    this.readOuts.close();

    for (const destination of this.destinations.values())
      this.disconnect(destination);
  }

  private connect(connection: RpcConnection, deliver: boolean): Destination {
    const previous = this.destinations.get(connection.id);

    if (previous) this.disconnect(previous);

    const deviceId = connection.identity
      ? notificationDevice(connection.identity)
      : 'server-device';

    const delivery = new NotificationDelivery(
      this.options,
      {
        eligible: (event): boolean => this.eligible(deviceId, event),
        hold: (event): boolean => this.isSpeaking(deviceId, event),
      },
      deliver,
    );

    return this.track(connection, deviceId, delivery);
  }

  private track(
    connection: RpcConnection,
    deviceId: string,
    delivery: NotificationDelivery,
  ): Destination {
    const destination: Destination = {
      connection,
      deviceId,
      delivery,
      disconnect: () => this.disconnect(destination),
    };

    this.destinations.set(connection.id, destination);
    connection.signal.addEventListener('abort', destination.disconnect, {
      once: true,
    });

    return destination;
  }

  private disconnect(destination: Destination): void {
    const { connection, delivery } = destination;
    connection.signal.removeEventListener('abort', destination.disconnect);
    delivery.stop();

    if (this.destinations.get(connection.id) !== destination) return;
    this.destinations.delete(connection.id);
    this.attention.forget(connection.id);
  }

  private publish(fact: NotificationFact): void {
    const id = notificationId(fact);

    if (this.recent.has(id)) return;
    this.remember(id);

    this.deliver({
      ...fact,
      id,
      serverId: this.input.serverId,
      occurredAt: this.options.now(),
    });
  }

  private eligible(deviceId: string, notification: NotificationEvent): boolean {
    if (this.attention.includes(deviceId, notification.sessionId)) return false;

    if (notification.kind === 'turn_ended')
      return (
        !this.readOuts.heard(deviceId, notification) &&
        hasUnreadTurnResult(this.input.database, notification)
      );

    const session =
      this.input.sessions.getSnapshot().context.sessions[
        notification.sessionId
      ];

    const key = inputRequestKey(notification);

    return (
      !!session &&
      pendingNotificationInputs(session).some(
        (input) => inputRequestKey(input) === key,
      )
    );
  }

  private deliver(notification: NotificationEvent): void {
    this.push.enqueue(notification);

    for (const destination of this.destinations.values())
      destination.delivery.enqueue(
        notification,
        this.deliveryDelay(destination.deviceId, notification),
      );
  }

  private isSpeaking(deviceId: string, event: NotificationEvent): boolean {
    return (
      event.kind === 'turn_ended' && this.readOuts.isSpeaking(deviceId, event)
    );
  }

  private deliveryDelay(
    deviceId: string,
    notification: NotificationEvent,
  ): number {
    return notification.kind === 'turn_ended' &&
      this.readOuts.mayHear(deviceId, notification.sessionId)
      ? this.options.readOutGraceMs
      : 0;
  }

  private suppress(deviceId: string, sessionId: string): void {
    this.push.suppress(deviceId, sessionId);

    for (const destination of this.destinations.values())
      if (destination.deviceId === deviceId)
        destination.delivery.suppress(sessionId);
  }

  private remember(id: string): void {
    this.recent.add(id);

    if (this.recent.size <= recentNotificationLimit) return;
    const first = this.recent.values().next().value;

    if (first) this.recent.delete(first);
  }
}
