import { useEffect } from 'react';
import { useAppServers } from '#features/servers';
import { publishDesktopSessionBadge } from './desktop-session-badge';
import { useDeviceNotifications } from './device-notifications';
import { useAttentionCounts } from './session-attention';

function useBadgeMode(): 'local' | 'server' | 'clear' {
  const phone = useDeviceNotifications()?.sessionBadge;
  const { servers } = useAppServers();

  if (phone?.platform !== 'ios') return 'local';

  if (servers.length !== 1) return 'clear';

  return phone.allowed ? 'server' : 'local';
}

export const useServerBadge = (): boolean => useBadgeMode() === 'server';

export function SessionBadge(): null {
  const present = useDeviceNotifications()?.sessionBadge?.present;
  const { attention } = useAttentionCounts();
  const count = useBadgeMode() === 'clear' ? 0 : attention;

  useEffect(() => {
    return present ? present(count) : publishDesktopSessionBadge(count);
  }, [count, present]);

  return null;
}
