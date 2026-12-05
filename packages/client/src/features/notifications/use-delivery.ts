import type { NotificationEvent } from '@repo/contracts';
import { useCallback, useEffect, useRef } from 'react';
import { type Navigate, sessionHref } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import { showDesktopNotification } from './show-desktop-notification';

export type PhoneNotificationPresenter = (
  event: NotificationEvent,
  serverId: string,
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
      presentOnPhone?.(event, serverId) ??
      showDesktopNotification(event, (id) =>
        open.current(sessionHref(id, serverId)),
      ),
    [presentOnPhone, serverId],
  );
}
