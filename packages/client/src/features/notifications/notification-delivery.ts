import type { NotificationEvent } from '@repo/contracts';
import type { Navigate } from '#lib/product/navigation/navigation';
import { sessionHref } from '../../lib/product/navigation/session-href';
import {
  showDesktopNotification,
  supportsDesktopNotifications,
} from './show-desktop-notification';

export interface NotificationDelivery {
  supported: boolean;
  show: (event: NotificationEvent) => boolean | Promise<boolean>;
}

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
}: Presentation): boolean {
  return showDesktopNotification(event, (id) =>
    navigate(
      sessionHref(
        id,
        serverHandle,
        event.kind === 'input_requested' ? event.requestId : undefined,
      ),
    ),
  );
}
