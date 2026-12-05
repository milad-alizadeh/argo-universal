import type {
  NotificationStreamEvent,
  NotificationEvent,
} from '@repo/contracts';
import type { RpcConnection } from '../rpc';
import { NotificationAttention } from './attention';
import { NotificationDelivery } from './delivery';
import { type NotificationFact, notificationId } from './facts';
import { pendingNotificationInput } from './input-source';
import {
  type NotificationOptions,
  notificationOptions,
  recentNotificationLimit,
} from './options';
import { PushDelivery } from './push-delivery';
import { PushRegistrations } from './push-registrations';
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

const reportingDevice = (connection: RpcConnection): string =>
  connection.identity?.serverDevice === false
    ? connection.identity.deviceId
    : 'server-device';

export interface NotificationsInput extends NotificationSources {
  serverId: string;
  serverPublicKey: string;
  notificationOptions?: NotificationOptions;
}

export class Notifications {
  private readonly destinations = new Map<string, Destination>();
  private readonly recent = new Set<string>();
  private readonly options: Required<NotificationOptions>;
  private readonly attention: NotificationAttention;
  private readonly push: PushDelivery;
  private readonly registrations: PushRegistrations;
  private readonly stopSources: () => void;

  public constructor(private readonly input: NotificationsInput) {
    this.options = notificationOptions(input.notificationOptions);
    this.attention = new NotificationAttention(
      this.options.attentionLeaseMs,
      this.options.now,
    );
    this.registrations = new PushRegistrations(
      input.database,
      input.databaseWriter,
    );
    this.push = new PushDelivery(
      input.serverPublicKey,
      this.registrations,
      (deviceId, event) => this.eligible(deviceId, event),
    );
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
  ): Promise<void> {
    return this.registrations.set(deviceId, token);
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
    this.push.close();

    for (const destination of this.destinations.values())
      this.disconnect(destination);
  }

  private connect(connection: RpcConnection, deliver: boolean): Destination {
    const previous = this.destinations.get(connection.id);

    if (previous) this.disconnect(previous);

    const deviceId = reportingDevice(connection);
    const delivery = new NotificationDelivery(
      this.options,
      (event) => this.eligible(deviceId, event),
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
    if (notification.kind !== 'input_requested') return true;

    const session =
      this.input.sessions.getSnapshot().context.sessions[
        notification.sessionId
      ];
    const current = session && pendingNotificationInput(session);

    return (
      current?.requestId === notification.requestId &&
      current.requestKind === notification.requestKind &&
      current.turnId === notification.turnId
    );
  }

  private deliver(notification: NotificationEvent): void {
    if (notification.kind === 'input_requested')
      this.push.enqueue(notification);
    for (const destination of this.destinations.values())
      destination.delivery.enqueue(notification);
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
