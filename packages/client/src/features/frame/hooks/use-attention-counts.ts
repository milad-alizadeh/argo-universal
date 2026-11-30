import { useSubscription } from '@trpc/tanstack-react-query';
import { useResubscribeOnReconnect } from '#features/connection';
import { useTRPC } from '#features/connection';
import type { AttentionCounts } from '../utils/attention-badge';

// The Sessions that need input or are Unread, and those of them Scheduled lists, live from the Server, for every badge.
export function useAttentionCounts(): AttentionCounts {
  const trpc = useTRPC();
  const counts = useSubscription(trpc.session.counts.subscriptionOptions());
  useResubscribeOnReconnect(counts);

  // An older Server sends no `scheduledAttention`, so it counts every Session on Sessions as before.
  return {
    attention: counts.data?.attention ?? 0,
    scheduledAttention: counts.data?.scheduledAttention ?? 0,
  };
}
