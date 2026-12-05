import { useCallback, useEffect, useRef } from 'react';
import type { Navigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import {
  presentNotification,
  supportsNotificationDelivery,
  type NotificationDelivery,
  type PhoneNotificationPresenter,
} from './notification-delivery';

export function useNotificationDelivery(
  navigate: Navigate,
  presentOnPhone?: PhoneNotificationPresenter,
): NotificationDelivery {
  const { id: serverHandle } = useServerScope();
  const open = useRef(navigate);

  useEffect(() => {
    open.current = navigate;
  }, [navigate]);

  const show = useCallback<NotificationDelivery['show']>(
    (event) =>
      presentNotification({
        event,
        serverHandle,
        navigate: (href) => open.current(href),
        presentOnPhone,
      }),
    [presentOnPhone, serverHandle],
  );

  return { supported: supportsNotificationDelivery(presentOnPhone), show };
}
