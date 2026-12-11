import type {
  DesktopAlert,
  DesktopAlertResult,
  NotificationEvent,
} from '@repo/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import type { DesktopNotificationRoute } from './desktop-notification-route';
import { showDesktopNotification } from './show-desktop-notification.web';

let clickAlert: (() => void) | undefined;

class PageNotification {
  static readonly permission = 'granted';
  close = vi.fn<() => void>();

  set onclick(click: () => void) {
    clickAlert = click;
  }
}

afterEach(() => vi.unstubAllGlobals());

const unsubscribe = (): void => {};

it('opens Server B and its exact request when the desktop alert is clicked', () => {
  const open = vi.fn<(route: DesktopNotificationRoute) => void>();
  const show = vi.fn<() => void>();

  const event: NotificationEvent = {
    kind: 'input_requested',
    id: 'alert',
    serverId: 'server-b-storage-id',
    sessionId: 'session-with-input',
    title: 'Session needs input',
    occurredAt: 1,
    turnId: null,
    requestId: 'request-b',
    requestKind: 'permission',
  };

  vi.stubGlobal('Notification', PageNotification);
  vi.stubGlobal('window', { argo: { window: { show } } });
  expect(showDesktopNotification(event, 'server-b-pairing-key', open)).toBe(
    true,
  );
  clickAlert?.();

  expect(show).toHaveBeenCalledOnce();
  expect(open).toHaveBeenCalledWith({
    serverId: 'server-b-pairing-key',
    sessionId: 'session-with-input',
    requestId: 'request-b',
  });
});

const askEvent: NotificationEvent = {
  kind: 'turn_ended',
  id: 'ending',
  serverId: 'server-a',
  sessionId: 'session-a',
  title: 'Session finished',
  occurredAt: 1,
  turnId: 'turn-a',
};

it('reports an alert the desktop app could not show as not shown, so it is not acknowledged', async () => {
  const shownBy = vi.fn<(alert: DesktopAlert) => Promise<DesktopAlertResult>>(
    async () => ({
      shown: false,
      reason: 'Notifications are not allowed for this application',
    }),
  );

  vi.stubGlobal('window', {
    argo: {
      window: { show: vi.fn<() => void>() },
      notifications: { show: shownBy, onClick: () => unsubscribe },
    },
  });

  await expect(
    showDesktopNotification(askEvent, 'server-a', vi.fn()),
  ).resolves.toBe(false);
  expect(shownBy).toHaveBeenCalledWith({
    id: 'server-a:session-a',
    title: 'Session finished',
    body: 'Turn ended',
    silent: true,
  });
});

it('opens the Session when the person clicks an alert the desktop app showed', async () => {
  let click: ((id: string) => void) | undefined;
  const open = vi.fn<(route: DesktopNotificationRoute) => void>();
  vi.stubGlobal('window', {
    argo: {
      window: { show: vi.fn<() => void>() },
      notifications: {
        show: async (): Promise<DesktopAlertResult> => ({ shown: true }),
        onClick: (listener: (id: string) => void): (() => void) => {
          click = listener;

          return unsubscribe;
        },
      },
    },
  });

  await expect(
    showDesktopNotification(askEvent, 'server-a', open),
  ).resolves.toBe(true);
  click?.('server-a:session-a');

  expect(open).toHaveBeenCalledWith({
    serverId: 'server-a',
    sessionId: 'session-a',
  });
});
