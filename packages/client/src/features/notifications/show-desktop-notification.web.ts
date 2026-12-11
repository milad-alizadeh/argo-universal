import type { DesktopBridge, NotificationEvent } from '@repo/contracts';
import type { DesktopNotificationRoute } from './desktop-notification-route';
import { notificationBody } from './notification-body';

declare global {
  interface Window {
    argo?: DesktopBridge;
  }
}

const hasDesktopWindow = (bridge: DesktopBridge | undefined): boolean =>
  typeof bridge?.window?.show === 'function';

export const supportsDesktopNotifications = (): boolean =>
  hasDesktopWindow(globalThis.window?.argo) &&
  typeof Notification !== 'undefined';

function createNotification(event: NotificationEvent): Notification | null {
  if (Notification.permission === 'denied') return null;

  const thread = `${event.serverId}:${event.sessionId}`;

  const tag =
    event.kind === 'input_requested' ? `${thread}:${event.requestId}` : thread;

  try {
    return new Notification(event.title, {
      body: notificationBody(event.kind),
      silent: event.kind === 'turn_ended',
      tag,
    });
  } catch {
    return null;
  }
}

export function showDesktopNotification(
  event: NotificationEvent,
  serverId: string,
  open: (route: DesktopNotificationRoute) => void,
): boolean {
  const notification = createNotification(event);

  if (!notification) return false;
  notification.onclick = (): void => {
    window.argo?.window.show();
    open({
      serverId,
      sessionId: event.sessionId,
      ...(event.kind === 'input_requested' && { requestId: event.requestId }),
    });
    notification.close();
  };

  return true;
}
