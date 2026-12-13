import type {
  DesktopAlertResult,
  NotificationEvent,
  NotificationTest,
} from '@repo/contracts';
import type { DesktopNotificationRoute } from './desktop-notification-route';

export const supportsDesktopNotifications = (): boolean => false;

export function showDesktopNotification(
  _event: NotificationEvent,
  _serverId: string,
  _open: (route: DesktopNotificationRoute) => void,
): boolean {
  return false;
}

export function showDesktopTest(
  _test: NotificationTest,
): Promise<DesktopAlertResult> {
  return Promise.resolve({
    shown: false,
    reason: 'This Device shows notifications through push',
  });
}
