import {
  type DesktopAlertResult,
  notificationFailureLimit,
  type NotificationStreamEvent,
  type NotificationEvent,
  type NotificationTest,
} from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import type { TRPCClient } from '@trpc/client';

// The two Server calls the consumer makes; the tRPC client satisfies it.
export interface NotificationClient {
  notifications: Pick<
    TRPCClient<AppRouter>['notifications'],
    'attention' | 'acknowledge'
  >;
}

type Deliver = (notification: NotificationEvent) => boolean | Promise<boolean>;

type DeliverTest = (test: NotificationTest) => Promise<DesktopAlertResult>;

const unanswered: DeliverTest = () =>
  Promise.resolve({ shown: false, reason: 'This App shows no test alerts' });

const displayedNotificationLimit = 2048;

export class NotificationConsumer {
  private readonly scheduling = new Set<string>();
  private readonly displayed = new Set<string>();
  private sessionId: string | null = null;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private active = false;
  private ready = false;

  public constructor(
    private readonly client: NotificationClient,
    private readonly deliver: Deliver,
    private readonly deliverTest: DeliverTest = unanswered,
  ) {}

  public start(): void {
    this.active = true;
  }

  public stop(): void {
    this.active = false;
    this.disconnected();
  }

  public disconnected(): void {
    this.ready = false;
    clearInterval(this.heartbeat);
  }

  public attention(sessionId: string | null): void {
    this.sessionId = sessionId;
    this.report();
  }

  public receive(event: NotificationStreamEvent): void {
    if (!this.active) return;

    if (event.type === 'ready') return this.connected(event.heartbeatMs);

    if (event.type === 'test') return this.test(event.test);
    this.notification(event.notification);
  }

  // A test alert is answered either way, so the Server can report why the system did not show it.
  private test(test: NotificationTest): void {
    void this.deliverTest(test)
      .catch((): DesktopAlertResult => ({
        shown: false,
        reason: 'The App could not show it',
      }))
      .then((result) =>
        this.client.notifications.acknowledge.mutate(
          result.shown
            ? { id: test.id }
            : {
                id: test.id,
                // The Server takes a reason of limited length; macOS's may be longer.
                failure: result.reason.slice(0, notificationFailureLimit),
              },
        ),
      )
      .catch(() => {});
  }

  private connected(heartbeatMs: number): void {
    this.ready = true;
    clearInterval(this.heartbeat);
    this.report();
    this.heartbeat = setInterval(() => this.report(), heartbeatMs);
  }

  private report(): void {
    if (!this.ready) return;
    void this.client.notifications.attention
      .mutate({ sessionId: this.sessionId })
      .catch(() => {});
  }

  private notification(notification: NotificationEvent): void {
    const key = `${notification.serverId}:${notification.id}`;

    if (this.displayed.has(key)) return this.acknowledge(notification.id);

    if (this.scheduling.has(key)) return;

    const delivered = this.deliver(notification);

    if (typeof delivered === 'boolean') {
      if (delivered) this.shown(key, notification.id);

      return;
    }

    this.scheduling.add(key);
    void delivered.then(
      (shown) => {
        this.scheduling.delete(key);

        if (shown) this.shown(key, notification.id);
      },
      () => this.scheduling.delete(key),
    );
  }

  private shown(key: string, id: string): void {
    this.remember(key);
    this.acknowledge(id);
  }

  private acknowledge(id: string): void {
    void this.client.notifications.acknowledge.mutate({ id }).catch(() => {});
  }

  private remember(key: string): void {
    this.displayed.add(key);

    if (this.displayed.size <= displayedNotificationLimit) return;
    const first = this.displayed.values().next().value;

    if (first) this.displayed.delete(first);
  }
}
