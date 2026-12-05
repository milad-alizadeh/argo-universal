import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  notificationPreference,
  type PreferenceStore,
  saveNotificationPreference,
} from './notification-preference-query';

const storageKey = 'device-system-notifications';

const deviceStore: PreferenceStore = {
  read: () => AsyncStorage.getItem(storageKey),
  write: (value) => AsyncStorage.setItem(storageKey, value),
};

// Undefined until the stored choice has been read.
export function useNotificationPreference(): readonly [
  boolean | undefined,
  (enabled: boolean) => void,
] {
  const client = useQueryClient();
  const { data } = useQuery(notificationPreference(deviceStore));

  return [
    data,
    (enabled) => saveNotificationPreference(client, deviceStore, enabled),
  ];
}
