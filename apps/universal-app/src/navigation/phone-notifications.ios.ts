import { sessionHref, type PhoneNotificationPresenter } from '@repo/client';
import * as Notifications from 'expo-notifications';
import { router, useRootNavigationState } from 'expo-router';
import { useEffect } from 'react';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let permission: Promise<boolean> | undefined;

async function canNotify(): Promise<boolean> {
  const status = await Notifications.getPermissionsAsync();
  if (status.granted || !status.canAskAgain) return status.granted;

  return (
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true },
    })
  ).granted;
}

function allowed(): Promise<boolean> {
  permission ??= canNotify().finally(() => {
    permission = undefined;
  });
  return permission;
}

const presentOnPhone: PhoneNotificationPresenter = async (event, serverId) => {
  if (!(await allowed())) return false;

  await Notifications.scheduleNotificationAsync({
    identifier: `${serverId}:${event.id}`,
    content: {
      title: event.title,
      body: event.kind === 'turn_ended' ? 'Turn ended' : 'Needs your input',
      data: { argoSessionId: event.sessionId, argoServerId: serverId },
    },
    trigger: null,
  });

  return true;
};

function openNotification(response: Notifications.NotificationResponse): void {
  const { argoSessionId, argoServerId } =
    response.notification.request.content.data ?? {};
  if (typeof argoSessionId !== 'string' || typeof argoServerId !== 'string')
    return;

  Notifications.clearLastNotificationResponse();
  router.navigate(sessionHref(argoSessionId, argoServerId));
}

export function usePhoneNotifications(): PhoneNotificationPresenter {
  const ready = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (!ready) return;

    const subscription =
      Notifications.addNotificationResponseReceivedListener(openNotification);
    const last = Notifications.getLastNotificationResponse();
    if (last) openNotification(last);

    return (): void => subscription.remove();
  }, [ready]);

  return presentOnPhone;
}
