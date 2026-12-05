import {
  type DeviceNotifications,
  needsInputNotificationChannel,
  type SystemNotificationPermission,
  turnCompletionsNotificationChannel,
} from '@repo/client';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { useNotificationPreference } from './notification-preference';
import { useNotificationResponses } from './notification-responses';
import { presentSessionBadge } from './session-badge.native';

async function prepareChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync(
    needsInputNotificationChannel,
    {
      name: 'Needs Input',
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    },
  );
  await Notifications.setNotificationChannelAsync(
    turnCompletionsNotificationChannel,
    {
      name: 'Turn completions',
      importance: Notifications.AndroidImportance.LOW,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      sound: null,
    },
  );
}

async function askPermission(): Promise<void> {
  await prepareChannels();
  const permission = await Notifications.getPermissionsAsync();

  if (!permission.granted && permission.canAskAgain)
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
}

function permissionLabel(
  permission: Notifications.NotificationPermissionsStatus,
): SystemNotificationPermission {
  if (permission.granted) return 'Allowed';

  return permission.status === 'undetermined' ? 'Not requested' : 'Blocked';
}

const openSystemSettings = (): void => {
  void Linking.openSettings().catch(() => {});
};

function useNativePermission(): PermissionState {
  const [permission, setPermission] =
    useState<SystemNotificationPermission>('Checking');

  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useNotificationPreference();

  const choose = (next: boolean): void => {
    if (!next) {
      setEnabled(false);

      return;
    }

    setBusy(true);
    void askPermission()
      .then(
        () => setEnabled(true),
        () => setPermission('Unavailable'),
      )
      .finally(() => setBusy(false));
  };

  return { enabled, permission, setPermission, busy, choose };
}

interface PermissionState {
  enabled: boolean | undefined;
  permission: SystemNotificationPermission;
  setPermission: (permission: SystemNotificationPermission) => void;
  busy: boolean;
  choose: (enabled: boolean) => void;
}

interface PushAvailability {
  pushToken: string | null | undefined;
  pushUnavailable: boolean;
  badgeAllowed: boolean;
}

const checkingPush: PushAvailability = {
  pushToken: undefined,
  pushUnavailable: false,
  badgeAllowed: false,
};

async function expoToken(
  devicePushToken?: Notifications.DevicePushToken,
): Promise<string | null> {
  try {
    await prepareChannels();

    const projectId =
      process.env.EXPO_PUBLIC_ARGO_EXPO_PROJECT_ID ??
      Constants.easConfig?.projectId;

    if (!projectId) return null;

    const expo = await Notifications.getExpoPushTokenAsync({
      devicePushToken,
      projectId,
    });

    return expo.data;
  } catch {
    return null;
  }
}

async function readPushAvailability(
  enabled: boolean,
  devicePushToken: Notifications.DevicePushToken | undefined,
  reportPermission: PermissionState['setPermission'],
): Promise<PushAvailability> {
  const permission = await Notifications.getPermissionsAsync().catch(
    () => null,
  );

  reportPermission(permission ? permissionLabel(permission) : 'Unavailable');

  if (!permission) return checkingPush;

  if (!enabled || !permission.granted)
    return { ...checkingPush, pushToken: null };

  const pushToken = await expoToken(devicePushToken);

  return {
    pushToken: pushToken ?? undefined,
    pushUnavailable: pushToken === null,
    badgeAllowed: permission.ios?.allowsBadge === true,
  };
}

function watchPushAvailability(
  enabled: boolean,
  report: (state: PushAvailability) => void,
  setPermission: PermissionState['setPermission'],
): () => void {
  let latest = 0;

  const refresh = (token?: Notifications.DevicePushToken): void => {
    const reading = ++latest;

    void readPushAvailability(enabled, token, (permission) => {
      if (reading === latest) setPermission(permission);
    }).then((availability) => {
      if (reading === latest) report(availability);
    });
  };

  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });

  const push = enabled
    ? Notifications.addPushTokenListener(refresh)
    : undefined;

  refresh();

  return (): void => {
    latest += 1;
    app.remove();
    push?.remove();
  };
}

function usePushToken(
  enabled: boolean | undefined,
  setPermission: PermissionState['setPermission'],
): PushAvailability {
  const [availability, setAvailability] = useState(checkingPush);

  useEffect(() => {
    if (enabled === undefined) return;

    return watchPushAvailability(
      enabled,
      (state) => {
        setAvailability((previous) => ({
          ...state,
          pushToken:
            state.pushToken === undefined
              ? previous.pushToken
              : state.pushToken,
        }));
      },
      setPermission,
    );
  }, [enabled, setPermission]);

  return enabled === false
    ? { ...checkingPush, pushToken: null }
    : availability;
}

export function useAppNotifications(): DeviceNotifications {
  const { enabled, permission, setPermission, busy, choose } =
    useNativePermission();

  const push = usePushToken(enabled, setPermission);
  useNotificationResponses(enabled === true);

  return {
    enabled,
    permission,
    busy,
    choose,
    openSystemSettings,
    desktopDelivery: false,
    pushToken: push.pushToken,
    pushUnavailable: push.pushUnavailable,
    sessionBadge: {
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      allowed: push.badgeAllowed,
      present: presentSessionBadge,
    },
  };
}
