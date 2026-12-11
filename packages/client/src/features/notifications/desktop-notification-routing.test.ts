import type { NotificationEvent } from '@repo/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import type { DesktopNotificationRoute } from './desktop-notification-route';
import { showDesktopNotification } from './show-desktop-notification.web';

let clickAlert: (() => void) | undefined;

class DesktopAlert {
  static readonly permission = 'granted';
  close = vi.fn<() => void>();

  set onclick(click: () => void) {
    clickAlert = click;
  }
}

afterEach(() => vi.unstubAllGlobals());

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

  vi.stubGlobal('Notification', DesktopAlert);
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
