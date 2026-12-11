import type {
  DesktopAlertResult,
  NotificationEvent,
  NotificationTest,
} from '@repo/contracts';
import type { Navigate } from '#lib/product/navigation/navigation';
import { sessionHref } from '../../lib/product/navigation/session-href';
import {
  showDesktopNotification,
  showDesktopTest,
  supportsDesktopNotifications,
} from './show-desktop-notification';

export interface NotificationDelivery {
  supported: boolean;
  show: (event: NotificationEvent) => boolean | Promise<boolean>;
  showTest: (test: NotificationTest) => Promise<DesktopAlertResult>;
}

export const presentTest = showDesktopTest;

export const supportsNotificationDelivery = supportsDesktopNotifications;

interface Presentation {
  event: NotificationEvent;
  serverHandle: string;
  navigate: Navigate;
}

export function presentNotification({
  event,
  serverHandle,
  navigate,
}: Presentation): boolean | Promise<boolean> {
  return showDesktopNotification(event, serverHandle, (route) =>
    navigate(sessionHref(route.sessionId, route.serverId, route.requestId)),
  );
}
