import type { NotificationEvent } from '@repo/contracts';
import type { DesktopNotificationRoute } from './desktop-notification-route';

export const supportsDesktopNotifications = (): boolean => false;

export function showDesktopNotification(
  _event: NotificationEvent,
  _serverId: string,
  _open: (route: DesktopNotificationRoute) => void,
): boolean {
  return false;
}
