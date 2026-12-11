import type {
  NotificationStreamEvent,
  NotificationEvent,
} from '@repo/contracts';
import type { NotificationTestResult } from '@repo/contracts/operations/notifications';
import type { RpcConnection } from '../rpc';
import { hasUnreadTurnResult, type Sessions } from '../sessions';
import { ExpoPush } from './expo-push';
import { ExpoTransport } from './expo-transport';
import { type NotificationFact, notificationId } from './facts';
import { inputRequestKey, pendingNotificationInputs } from './input-source';
import { NotificationQueue } from './notification-queue';
import { NotificationTests, type TestDestination } from './notification-test';
import {
  type NotificationOptions,
  notificationOptions,
  recentNotificationLimit,
} from './options';
import { PushRegistrations } from './push-registrations';
import {
  notificationDevice,
  type NotificationReadOutSource,
  serverDeviceId,
} from './read-outs';
import { SessionBadgeUpdates } from './session-badges';
import {
  NotificationSourcesObserver,
  type NotificationSources,
} from './sources';
import { StreamTransport } from './stream-transport';

interface Destination {
  connection: RpcConnection;
  deviceId: string;
  // Whether the App wants Notifications; only then is the stream attached to the queue.
  deliver: boolean;
  stream: StreamTransport;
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
  private readonly queue: NotificationQueue;
  private readonly outbox: ExpoPush;
  private readonly registrations: PushRegistrations;
  private readonly stopSources: () => void;
  private readonly sources: NotificationSourcesObserver;
  private readonly tests: NotificationTests;
  private badges?: SessionBadgeUpdates;

  public constructor(private readonly input: NotificationsInput) {
    this.options = notificationOptions(input.notificationOptions);
    this.queue = new NotificationQueue({
      options: this.options,
      conversation: input.conversation,
      stillApplies: (event): boolean => this.stillApplies(event),
      log: input.logNotification,
    });
    this.registrations = new PushRegistrations(
      input.database,
      input.databaseWriter,
    );
    this.outbox = new ExpoPush({
      registrations: this.registrations,
      log: input.logNotification,
    });
    this.queue.attach(
      new ExpoTransport({
        serverPublicKey: input.serverPublicKey,
        registrations: this.registrations,
        outbox: this.outbox,
      }),
    );
    this.tests = new NotificationTests({
      database: input.database,
      serverId: input.serverId,
      registrations: this.registrations,
      outbox: this.outbox,
      destinations: (): TestDestination[] =>
        Array.from(
          this.destinations.values(),
          (destination): TestDestination => ({
            deviceId: destination.deviceId,
            deliver: destination.deliver,
            test: (test): void => destination.stream.test(test),
          }),
        ),
      log: input.logNotification,
      now: this.options.now,
    });
    this.sources = new NotificationSourcesObserver(input, (fact) =>
      this.publish(fact),
    );
    this.stopSources = this.sources.start();
  }

  public report(connection: RpcConnection, sessionId: string | null): boolean {
    const destination = this.destinations.get(connection.id);

    if (!destination) return false;
    this.queue.view(connection.id, destination.deviceId, sessionId);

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

  public acknowledge(
    connection: RpcConnection,
    id: string,
    failure?: string,
  ): boolean {
    const stream = this.destinations.get(connection.id)?.stream;

    if (stream === undefined) return false;

    if (this.tests.answer(id, failure)) return true;

    return this.queue.acknowledge(stream, id);
  }

  /** Sends a test notification to every paired Device and reports each answer. */
  public test(): Promise<NotificationTestResult> {
    return this.tests.run();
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

      yield* destination.stream.events(combined);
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
    this.queue.close();
    this.outbox.close();

    for (const destination of this.destinations.values())
      this.disconnect(destination);
  }

  private connect(connection: RpcConnection, deliver: boolean): Destination {
    const previous = this.destinations.get(connection.id);

    if (previous) this.disconnect(previous);

    const deviceId = connection.identity
      ? notificationDevice(connection.identity)
      : serverDeviceId;

    const stream = new StreamTransport(deviceId);

    if (deliver) this.queue.attach(stream);

    return this.track(connection, { deviceId, stream, deliver });
  }

  private track(
    connection: RpcConnection,
    route: Pick<Destination, 'deviceId' | 'stream' | 'deliver'>,
  ): Destination {
    const destination: Destination = {
      connection,
      ...route,
      disconnect: () => this.disconnect(destination),
    };

    this.destinations.set(connection.id, destination);
    connection.signal.addEventListener('abort', destination.disconnect, {
      once: true,
    });

    return destination;
  }

  private disconnect(destination: Destination): void {
    const { connection, stream } = destination;
    connection.signal.removeEventListener('abort', destination.disconnect);

    this.queue.detach(stream);

    if (this.destinations.get(connection.id) !== destination) return;
    this.destinations.delete(connection.id);
    this.queue.forget(connection.id);
  }

  private publish(fact: NotificationFact): void {
    const id = notificationId(fact);

    if (this.recent.has(id)) return;
    this.remember(id);
    this.input.logNotification(
      `Notification ${id} published: ${fact.kind} in Session ${fact.sessionId}`,
    );

    this.queue.publish({
      ...fact,
      id,
      serverId: this.input.serverId,
      occurredAt: this.options.now(),
    });
  }

  /** Whether the Session still owes the person this Notification. */
  private stillApplies(notification: NotificationEvent): boolean {
    if (notification.kind === 'turn_ended')
      return this.completionApplies(notification);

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

  /** A Session that works again owes its ending once it is idle, unless a newer Turn ends first. */
  private completionApplies(
    notification: Extract<NotificationEvent, { kind: 'turn_ended' }>,
  ): boolean {
    const { sessionId, turnId } = notification;

    if (!this.sources.deferredUntilIdle({ sessionId, turnId }))
      return hasUnreadTurnResult(this.input.database, notification);
    this.recent.delete(notification.id);

    return false;
  }

  private remember(id: string): void {
    this.recent.add(id);

    if (this.recent.size <= recentNotificationLimit) return;
    const first = this.recent.values().next().value;

    if (first) this.recent.delete(first);
  }
}
