import type {
  DeviceNotifications,
  SystemNotificationPermission,
} from '@repo/client';
import { useEffect, useState } from 'react';
import { useNotificationPreference } from './notification-preference';

const notificationPermission = (): SystemNotificationPermission => {
  if (typeof Notification === 'undefined') return 'Unavailable';

  if (Notification.permission === 'granted') return 'Allowed';

  return Notification.permission === 'denied' ? 'Blocked' : 'Not requested';
};

export function useAppNotifications(): DeviceNotifications | null {
  const [enabled, setEnabled] = useNotificationPreference();
  const [permission, setPermission] = useState(notificationPermission);
  const [busy, setBusy] = useState(false);
  const bridge = globalThis.window?.argo;
  const desktop = bridge !== undefined;
  const openSystemSettings = bridge?.openNotificationSettings;

  useEffect(() => {
    if (!desktop) return;
    const refresh = (): void => setPermission(notificationPermission());
    window.addEventListener('focus', refresh);

    return (): void => window.removeEventListener('focus', refresh);
  }, [desktop]);

  if (!desktop || permission === 'Unavailable') return null;

  const choose = (next: boolean): void => {
    setEnabled(next);

    if (!next || Notification.permission !== 'default') return;
    setBusy(true);
    void Notification.requestPermission()
      .then(
        () => setPermission(notificationPermission()),
        () => setPermission('Unavailable'),
      )
      .finally(() => setBusy(false));
  };

  return {
    settings: {
      enabled,
      permission,
      busy,
      choose,
      openSystemSettings,
    },
    delivery:
      permission === 'Blocked' && openSystemSettings
        ? { kind: 'desktop-unavailable' }
        : {
            kind:
              enabled === true && permission === 'Allowed' ? 'desktop' : 'idle',
          },
  };
}
