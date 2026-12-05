import { useAppServers, useAttentionCounts } from '@repo/client';
import { setBadgeCountAsync } from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { sessionIconBadgeCount } from './session-icon-badge-count';

let badgeWrite = Promise.resolve();

// Keep a slow native write for an earlier snapshot from overriding a clear.
function publishBadge(count: number): void {
  badgeWrite = badgeWrite
    .then(async () => {
      await setBadgeCountAsync(count);
    })
    // The system can deny badge access, and support varies by launcher.
    .catch(() => {});
}

export function useSessionIconBadge(): void {
  const { servers } = useAppServers();
  const { attention } = useAttentionCounts();
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const count = sessionIconBadgeCount(platform, servers.length, attention);

  useEffect(() => {
    if (AppState.currentState === 'active') publishBadge(count);

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') publishBadge(count);
    });

    return (): void => subscription.remove();
  }, [count]);
}
