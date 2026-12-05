import {
  NotificationPushRoute,
  notificationSessionAt,
  notificationTapRoute,
  sessionHref,
  useAppServers,
} from '@repo/client';
import * as Notifications from 'expo-notifications';
import {
  router,
  useGlobalSearchParams,
  usePathname,
  useRootNavigationState,
} from 'expo-router';
import { useEffect, useEffectEvent } from 'react';

type Push = NotificationPushRoute;
type Notification = Notifications.Notification;

const routeOf = (notification: Notification): Push | undefined => {
  const data = notification.request.content.data ?? {};

  return NotificationPushRoute.safeParse(data).data;
};

function legacyIdentifier({ request }: Notification): string | undefined {
  // Expo iOS serializes the nil trigger used for immediate local alerts as unknown.
  const trigger = request.trigger;
  return !trigger || ('type' in trigger && trigger.type === 'unknown')
    ? request.identifier
    : undefined;
}

const seen = new Set<string>();
const foregroundNotificationLimit = 256;

function consume({ argoServerId, argoNotificationId }: Push): boolean {
  const key = JSON.stringify([argoServerId, argoNotificationId]);
  if (seen.has(key)) return false;
  seen.add(key);

  if (seen.size > foregroundNotificationLimit) {
    const first = seen.values().next().value;
    if (first !== undefined) seen.delete(first);
  }

  return true;
}

export function useNotificationResponses(enabled: boolean): void {
  const ready = Boolean(useRootNavigationState()?.key);
  const path = usePathname();
  const { server } = useGlobalSearchParams<{ server?: string }>();
  const { servers, lookingAt } = useAppServers();

  const canPresent = useEffectEvent((notification: Notification): boolean => {
    const route = routeOf(notification);

    if (
      !enabled ||
      !route ||
      !servers.some(({ id }) => id === route.argoServerId)
    )
      return false;

    const viewing = notificationSessionAt(path, {
      shownServerId: server ?? lookingAt,
      listenerServerId: route.argoServerId,
    });
    return consume(route) && viewing !== route.argoSessionId;
  });

  const open = useEffectEvent(
    (response: Notifications.NotificationResponse): void => {
      Notifications.clearLastNotificationResponse();
      const { notification } = response;
      const route = notificationTapRoute(
        notification.request.content.data,
        servers,
        legacyIdentifier(notification),
      );

      if (route)
        router.navigate(
          sessionHref(
            route.argoSessionId,
            route.argoServerId,
            route.argoRequestId,
          ),
        );
    },
  );

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        const show = canPresent(notification);
        return {
          shouldShowBanner: show,
          shouldShowList: show,
          shouldPlaySound:
            show && Boolean(routeOf(notification)?.argoRequestId),
          shouldSetBadge: false,
        };
      },
    });
    return () => Notifications.setNotificationHandler(null);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const subscription =
      Notifications.addNotificationResponseReceivedListener(open);
    const last = Notifications.getLastNotificationResponse();

    if (last) open(last);

    return () => subscription.remove();
  }, [ready]);
}
