import type { NotificationEvent } from '@repo/contracts';
import type { Navigate } from '#lib/product/navigation/navigation';
import { sessionHref } from '../../lib/product/navigation/session-href';
import { notificationBody } from './notification-body';
import {
  showDesktopNotification,
  supportsDesktopNotifications,
} from './show-desktop-notification';

interface PhoneNotification {
  id: string;
  title: string;
  body: string;
  sessionId: string;
  serverHandle: string;
}

export type PhoneNotificationPresenter = (
  notification: PhoneNotification,
) => Promise<boolean>;

export interface NotificationDelivery {
  supported: boolean;
  show: (event: NotificationEvent) => boolean | Promise<boolean>;
}

export function supportsNotificationDelivery(
  presentOnPhone?: PhoneNotificationPresenter,
): boolean {
  return presentOnPhone !== undefined || supportsDesktopNotifications();
}

interface Presentation {
  event: NotificationEvent;
  serverHandle: string;
  navigate: Navigate;
  presentOnPhone?: PhoneNotificationPresenter;
}

export function presentNotification({
  event,
  serverHandle,
  navigate,
  presentOnPhone,
}: Presentation): boolean | Promise<boolean> {
  if (presentOnPhone)
    return presentOnPhone({
      id: event.id,
      title: event.title,
      body: notificationBody(event.kind),
      sessionId: event.sessionId,
      serverHandle,
    });

  return showDesktopNotification(event, (id) =>
    navigate(sessionHref(id, serverHandle)),
  );
}
