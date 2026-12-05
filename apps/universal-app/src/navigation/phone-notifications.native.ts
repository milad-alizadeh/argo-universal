import type { DeviceNotifications } from '@repo/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Linking } from 'react-native';
import { expoPushSystem } from './expo-push-system.native';
import { useNotificationPreference } from './notification-preference';
import { useNotificationResponses } from './notification-responses';
import {
  askNotificationPermission,
  pushAvailability,
  pushAvailabilityKey,
} from './push-availability';
import { presentSessionBadge } from './session-badge.native';

const openSystemSettings = (): void => {
  void Linking.openSettings().catch(() => {});
};

export function useAppNotifications(): DeviceNotifications {
  const client = useQueryClient();
  const [enabled, setEnabled] = useNotificationPreference();

  const availability = useQuery({
    ...pushAvailability(expoPushSystem, enabled === true),
    enabled: enabled !== undefined,
  });

  const choose = useMutation({
    mutationFn: async (next: boolean): Promise<boolean> => {
      if (next) await askNotificationPermission(expoPushSystem);

      return next;
    },
    onSuccess: (next) => {
      setEnabled(next);
      void client.invalidateQueries({ queryKey: pushAvailabilityKey });
    },
  });

  // A rotated device token changes the Expo token the Server must hold.
  useEffect(() => {
    if (enabled !== true) return;

    const subscription = Notifications.addPushTokenListener((token) => {
      void client.fetchQuery(
        pushAvailability(expoPushSystem, true, token.data),
      );
    });

    return (): void => subscription.remove();
  }, [client, enabled]);

  useNotificationResponses(enabled === true);

  return {
    settings: {
      enabled,
      permission: choose.isError
        ? 'Unavailable'
        : (availability.data?.permission ?? 'Checking'),
      busy: choose.isPending,
      choose: choose.mutate,
      openSystemSettings,
    },
    delivery: availability.data?.delivery ?? { kind: 'idle' },
    sessionBadge: {
      platform: expoPushSystem.platform,
      present: presentSessionBadge,
    },
  };
}
