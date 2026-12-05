import { createContext, useContext } from 'react';

export type SystemNotificationPermission =
  | 'Checking'
  | 'Allowed'
  | 'Not requested'
  | 'Blocked'
  | 'Unavailable';

// What the Notifications Settings page shows and changes.
export interface NotificationSettings {
  // Undefined until this Device's stored choice has been read.
  enabled: boolean | undefined;
  permission: SystemNotificationPermission;
  busy: boolean;
  choose: (enabled: boolean) => void;
  openSystemSettings?: () => void;
}

// How this Device presents Session notifications right now.
export type NotificationDelivery =
  // Nothing to deliver or register: still reading, desktop with delivery off, or no system support.
  | { kind: 'idle' }
  | { kind: 'desktop' }
  | { kind: 'desktop-unavailable' }
  // A null token revokes this Device's live Server registration; badge is the system's badge permission.
  | { kind: 'push'; token: string | null; badge: boolean }
  // Push is on and allowed but Expo supplied no token; the Server registration stays as it is.
  | { kind: 'push-unavailable'; badge: boolean };

// Whether the system lets this Device show the Server's icon badge count.
export const deliveryBadge = (delivery: NotificationDelivery): boolean =>
  (delivery.kind === 'push' || delivery.kind === 'push-unavailable') &&
  delivery.badge;

// The phone's own icon badge, which the Server drives only on iOS with one paired Server.
export interface SessionBadgeSurface {
  platform: 'ios' | 'android';
  present: (count: number) => () => void;
}

export interface DeviceNotifications {
  settings: NotificationSettings;
  delivery: NotificationDelivery;
  // Absent on desktop and web, where the Session badge publishes through the desktop bridge.
  sessionBadge?: SessionBadgeSurface;
}

export const DeviceNotificationsContext =
  createContext<DeviceNotifications | null>(null);

export const useDeviceNotifications = (): DeviceNotifications | null =>
  useContext(DeviceNotificationsContext);
