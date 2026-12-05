import {
  type DeviceNotifications,
  needsInputNotificationChannel,
  type SystemNotificationPermission,
  turnCompletionsNotificationChannel,
} from '@repo/client';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { useNotificationPreference } from './notification-preference';
import { useNotificationResponses } from './notification-responses';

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

function usePushToken(
  enabled: boolean | undefined,
  setPermission: PermissionState['setPermission'],
): {
  pushToken: string | null | undefined;
  pushUnavailable: boolean;
  pushBadgeAllowed: boolean;
} {
  const [token, setToken] = useState<string | null>();
  const [pushUnavailable, setPushUnavailable] = useState(false);
  const [allowsBadge, setAllowsBadge] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    if (enabled === undefined) return;

    const refresh = async (
      devicePushToken?: Notifications.DevicePushToken,
    ): Promise<void> => {
      const started = ++generation.current;
      const permission = await Notifications.getPermissionsAsync().catch(
        () => undefined,
      );
      if (started !== generation.current) return;
      setAllowsBadge(
        Platform.OS === 'ios' && permission?.ios?.allowsBadge === true,
      );
      if (!permission) {
        setPermission('Unavailable');
        return;
      }
      setPermission(permissionLabel(permission));

      if (!enabled || !permission.granted) {
        setPushUnavailable(false);
        setToken(null);
        return;
      }

      try {
        await prepareChannels();
        const projectId =
          process.env.EXPO_PUBLIC_ARGO_EXPO_PROJECT_ID ??
          Constants.easConfig?.projectId;
        if (!projectId) {
          setPushUnavailable(true);
          return;
        }
        const expo = await Notifications.getExpoPushTokenAsync({
          devicePushToken,
          projectId,
        });

        if (started === generation.current) {
          setPushUnavailable(false);
          setToken(expo.data);
        }
      } catch {
        if (started === generation.current) setPushUnavailable(true);
      }
    };

    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    const push = enabled
      ? Notifications.addPushTokenListener((deviceToken) => {
          void refresh(deviceToken);
        })
      : undefined;

    if (!enabled) setToken(null);
    void refresh();

    return () => {
      generation.current++;
      app.remove();
      push?.remove();
    };
  }, [enabled, setPermission]);

  return {
    pushToken: enabled === false ? null : token,
    pushUnavailable,
    pushBadgeAllowed: enabled === true && allowsBadge,
  };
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
    ...push,
  };
}
