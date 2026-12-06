import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useTRPCClient } from '#features/connection';
import { useServerScope } from '#lib/product/server-scope';
import { prefetchSessionFeed } from '../api/prefetch-session-feed';

// Starts reading a Session's Feed and snapshot on this Server, for a press that is about to open its page.
export function usePrefetchSessionFeed(): (sessionId: string) => void {
  const queryClient = useQueryClient();
  const serverId = useServerScope().id;
  const client = useTRPCClient();

  return useCallback(
    (sessionId: string): void =>
      void prefetchSessionFeed({ queryClient, serverId, client }, sessionId),
    [queryClient, serverId, client],
  );
}
