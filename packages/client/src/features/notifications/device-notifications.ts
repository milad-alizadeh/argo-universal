import { createContext, useContext } from 'react';

export type SystemNotificationPermission =
  | 'Checking'
  | 'Allowed'
  | 'Not requested'
  | 'Blocked'
  | 'Unavailable';

export interface DeviceNotifications {
  enabled: boolean | undefined;
  permission: SystemNotificationPermission;
  busy: boolean;
  choose: (enabled: boolean) => void;
  openSystemSettings?: () => void;
  desktopDelivery: boolean;
  pushUnavailable?: boolean;
  sessionBadge?: {
    platform: 'ios' | 'android';
    allowed: boolean;
    present: (count: number) => () => void;
  };
  // Undefined while loading or on desktop; null revokes the live Server registration.
  pushToken?: string | null;
}

export const DeviceNotificationsContext =
  createContext<DeviceNotifications | null>(null);

export const useDeviceNotifications = (): DeviceNotifications | null =>
  useContext(DeviceNotificationsContext);
