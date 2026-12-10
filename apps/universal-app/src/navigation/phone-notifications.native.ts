import type { DeviceNotifications, NotificationDelivery } from '@repo/client';
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { expoPushSystem } from './expo-push-system.native';
import { useNotificationPreference } from './notification-preference';
import { useNotificationResponses } from './notification-responses';
import {
  askNotificationPermission,
  pushAvailability,
  pushAvailabilityKey,
  type PushAvailability,
  revoked,
} from './push-availability';
import { tokenRotation } from './push-token-rotation';
import { presentSessionBadge } from './session-badge.native';

const openSystemSettings = (): void => {
  void Linking.openSettings().catch(() => {});
};

// Opting out revokes the registration at once, without waiting for a permission reading.
function deliveryOf(
  enabled: boolean | undefined,
  reading: PushAvailability | undefined,
): NotificationDelivery {
  if (enabled === false) return revoked;

  return reading?.delivery ?? { kind: 'idle' };
}

// A rotated device token changes the Expo token the Server must hold; push-token-rotation.ts says what counts as one.
function useRotatedToken(client: QueryClient, enabled: boolean): void {
  const rotation = useRef(tokenRotation());

  useEffect(() => {
    if (!enabled) return;

    const subscription = Notifications.addPushTokenListener((token) => {
      if (!rotation.current.notice(token.data)) return;

      void client.invalidateQueries({ queryKey: pushAvailabilityKey });
    });

    return (): void => subscription.remove();
  }, [client, enabled]);
}

export function useAppNotifications(): DeviceNotifications {
  const client = useQueryClient();
  const [enabled, setEnabled] = useNotificationPreference();

  const availability = useQuery({
    ...pushAvailability(expoPushSystem, enabled === true),
    enabled: enabled !== undefined,
  });

  const ask = useMutation({
    mutationFn: () => askNotificationPermission(expoPushSystem),
    onSuccess: () => {
      setEnabled(true);
      void client.invalidateQueries({ queryKey: pushAvailabilityKey });
    },
    // Shown until the next reading of the system permission replaces it.
    onError: () => {
      client.setQueryData(pushAvailability(expoPushSystem, false).queryKey, {
        permission: 'Unavailable',
        delivery: { kind: 'idle' },
      });
    },
  });

  useRotatedToken(client, enabled === true);

  const choose = (next: boolean): void => {
    if (next) {
      ask.mutate();

      return;
    }

    setEnabled(false);
  };

  useNotificationResponses(enabled === true);

  return {
    settings: {
      enabled,
      permission: availability.data?.permission ?? 'Checking',
      busy: ask.isPending,
      choose,
      openSystemSettings,
    },
    delivery: deliveryOf(enabled, availability.data),
    sessionBadge: {
      platform: expoPushSystem.platform,
      present: presentSessionBadge,
    },
  };
}
