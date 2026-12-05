import {
  classifyNotificationPush,
  type NotificationPushRoute,
  notificationSessionAt,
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

let rejectedPushes = 0;

function routeOf(
  notification: Notification,
  servers: ReturnType<typeof useAppServers>['servers'],
  legacy?: string,
): Push | undefined {
  const { data, badge, title, body } = notification.request.content;

  if (
    typeof badge === 'number' &&
    !title &&
    !body &&
    Object.keys(data ?? {}).length === 0
  )
    return undefined;

  const result = classifyNotificationPush(data, servers, legacy);

  if (result.kind === 'malformed')
    console.error(`Rejected malformed Session push #${++rejectedPushes}`);

  return result.kind === 'session' ? result.route : undefined;
}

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

function notificationBehavior(
  show: boolean,
  needsInput: boolean,
): Notifications.NotificationBehavior {
  return {
    shouldShowBanner: show,
    shouldShowList: show,
    shouldPlaySound: show && needsInput,
    shouldSetBadge: false,
  };
}

function useForegroundPresentation(enabled: boolean): void {
  const path = usePathname();
  const { server } = useGlobalSearchParams<{ server?: string }>();
  const { servers, lookingAt } = useAppServers();

  const present = useEffectEvent(
    (notification: Notification): Notifications.NotificationBehavior => {
      const route = routeOf(notification, servers);

      if (!enabled || !route) return notificationBehavior(false, false);

      const viewing = notificationSessionAt(path, {
        shownServerId: server ?? lookingAt,
        listenerServerId: route.argoServerId,
      });

      return notificationBehavior(
        consume(route) && viewing !== route.argoSessionId,
        Boolean(route.argoRequestId),
      );
    },
  );

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => present(notification),
    });

    return (): void => Notifications.setNotificationHandler(null);
  }, []);
}

function useNotificationTaps(): void {
  const ready = Boolean(useRootNavigationState()?.key);
  const { servers } = useAppServers();

  const open = useEffectEvent(
    ({ notification }: Notifications.NotificationResponse): void => {
      Notifications.clearLastNotificationResponse();

      const route = routeOf(
        notification,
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
    if (!ready) return;

    const subscription =
      Notifications.addNotificationResponseReceivedListener(open);

    const last = Notifications.getLastNotificationResponse();

    if (last) open(last);

    return (): void => subscription.remove();
  }, [ready]);
}

export function useNotificationResponses(enabled: boolean): void {
  useForegroundPresentation(enabled);
  useNotificationTaps();
}
