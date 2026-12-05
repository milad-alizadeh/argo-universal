import type {
  NotificationDelivery,
  SystemNotificationPermission,
} from '@repo/client';
import { queryOptions, type UseQueryOptions } from '@tanstack/react-query';

export interface PermissionReading {
  granted: boolean;
  canAskAgain: boolean;
  status: 'granted' | 'denied' | 'undetermined';
  allowsBadge: boolean;
}

// What this module needs from the phone's notification system; expo-push-system.native.ts is the real one.
export interface PushSystem {
  platform: 'ios' | 'android';
  prepareChannels: () => Promise<void>;
  readPermission: () => Promise<PermissionReading>;
  requestPermission: () => Promise<void>;
  // A rotated device token is exchanged for the Expo token; rejects when Expo supplies none.
  readExpoToken: (deviceToken?: string) => Promise<string>;
}

export interface PushAvailability {
  permission: SystemNotificationPermission;
  delivery: NotificationDelivery;
}

// Asks the system for permission when it can still be asked, after the Android channels exist.
export async function askNotificationPermission(
  system: PushSystem,
): Promise<void> {
  await system.prepareChannels();
  const permission = await system.readPermission();

  if (!permission.granted && permission.canAskAgain)
    await system.requestPermission();
}

function permissionLabel(
  permission: PermissionReading,
): SystemNotificationPermission {
  if (permission.granted) return 'Allowed';

  return permission.status === 'undetermined' ? 'Not requested' : 'Blocked';
}

async function expoToken(
  system: PushSystem,
  deviceToken: string | undefined,
): Promise<string | null> {
  try {
    await system.prepareChannels();

    return await system.readExpoToken(deviceToken);
  } catch {
    return null;
  }
}

async function readPushAvailability(
  system: PushSystem,
  enabled: boolean,
  deviceToken: string | undefined,
): Promise<PushAvailability> {
  const permission = await system.readPermission().catch(() => null);

  if (!permission)
    return { permission: 'Unavailable', delivery: { kind: 'idle' } };

  const label = permissionLabel(permission);

  if (!enabled || !permission.granted)
    return {
      permission: label,
      delivery: { kind: 'push', token: null, badge: false },
    };

  const token = await expoToken(system, deviceToken);
  const badge = system.platform === 'ios' && permission.allowsBadge;

  return {
    permission: label,
    delivery:
      token === null
        ? { kind: 'push-unavailable', badge }
        : { kind: 'push', token, badge },
  };
}

export const pushAvailabilityKey = ['push-availability'] as const;

/*
 * A Device-only reading, so its key stays unscoped (ADR-0073). Stale at once so a return to the App rereads
 * the permission the person may have changed in system settings (focusManager follows AppState).
 */
export const pushAvailability = (
  system: PushSystem,
  enabled: boolean,
  deviceToken?: string,
): UseQueryOptions<
  PushAvailability,
  Error,
  PushAvailability,
  ['push-availability', boolean]
> =>
  queryOptions({
    queryKey: ['push-availability', enabled],
    queryFn: () => readPushAvailability(system, enabled, deviceToken),
    staleTime: 0,
    networkMode: 'always',
  });
