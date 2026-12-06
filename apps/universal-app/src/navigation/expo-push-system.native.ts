import {
  needsInputNotificationChannel,
  turnCompletionsNotificationChannel,
} from '@repo/client';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { PushSystem } from './push-availability';

const platform = Platform.OS === 'ios' ? 'ios' : 'android';

async function prepareChannels(): Promise<void> {
  if (platform !== 'android') return;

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

export const expoPushSystem: PushSystem = {
  platform,
  prepareChannels,
  async readPermission() {
    const permission = await Notifications.getPermissionsAsync();

    return {
      granted: permission.granted,
      canAskAgain: permission.canAskAgain,
      status: permission.status,
      allowsBadge: permission.ios?.allowsBadge === true,
    };
  },
  async requestPermission() {
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
  },
  async readExpoToken() {
    // A Release build reads its embedded app config, where easConfig is the whole config, so read extra.eas first.
    const projectId =
      process.env.EXPO_PUBLIC_ARGO_EXPO_PROJECT_ID ??
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    if (!projectId) throw new Error('No Expo project id');

    const expo = await Notifications.getExpoPushTokenAsync({
      projectId,
    });

    return expo.data;
  },
};
