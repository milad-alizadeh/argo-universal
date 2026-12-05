import type { NotificationEvent } from '@repo/contracts';
import { useCallback, useEffect, useRef } from 'react';
import { type Navigate, sessionHref } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import { notificationBody } from './notification-body';
import { showDesktopNotification } from './show-desktop-notification';

export type PhoneNotificationPresenter = (
  event: NotificationEvent,
  serverId: string,
  body: string,
) => Promise<boolean>;

export function useNotificationDelivery(
  navigate: Navigate,
  presentOnPhone?: PhoneNotificationPresenter,
): (event: NotificationEvent) => boolean | Promise<boolean> {
  const { id: serverId } = useServerScope();
  const open = useRef(navigate);
  useEffect(() => {
    open.current = navigate;
  }, [navigate]);

  return useCallback(
    (event) =>
      presentOnPhone?.(event, serverId, notificationBody(event)) ??
      showDesktopNotification(event, (id) =>
        open.current(sessionHref(id, serverId)),
      ),
    [presentOnPhone, serverId],
  );
}
