import type { NotificationEvent } from '@repo/contracts';
import { useCallback, useEffect, useRef } from 'react';
import { type Navigate, sessionHref } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import { showDesktopNotification } from './show-desktop-notification';

export function useNotificationDelivery(
  navigate: Navigate,
): (event: NotificationEvent) => boolean {
  const { id: serverId } = useServerScope();
  const open = useRef(navigate);
  useEffect(() => {
    open.current = navigate;
  }, [navigate]);

  return useCallback(
    (event) =>
      showDesktopNotification(event, (id) =>
        open.current(sessionHref(id, serverId)),
      ),
    [serverId],
  );
}
