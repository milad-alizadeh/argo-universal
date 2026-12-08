import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import { useServerPaired } from '#lib/product/server-scope';

// The Server's connection, green while it answers and amber while the App retries.
export function ServerConnection({
  connected,
}: {
  connected: boolean;
}): React.JSX.Element {
  return (
    <View
      role="img"
      accessibilityLabel={connected ? 'Connected' : 'Reconnecting'}
      className={cn(
        'size-1.75 shrink-0 rounded-full',
        connected ? 'bg-success' : 'bg-warning',
      )}
    />
  );
}

// The Server line's rule: a Server named for a paired computer shows its dot, and any Server shows it while it retries.
export function useShowsConnection(connected: boolean): boolean {
  return useServerPaired() || !connected;
}
