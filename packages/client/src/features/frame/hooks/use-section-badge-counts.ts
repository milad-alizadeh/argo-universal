import type { PluginBadge } from '@repo/contracts/plugins/runtime';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useResubscribeOnReconnect } from '#features/connection';
import { useTRPC } from '#features/connection';
import { useAttentionCounts } from '#features/notifications';
import type { SectionBadgeCounts } from '../utils/section-badge';

const noBadges: readonly PluginBadge[] = [];

// Each Plugin nav item's badge count, live from the Server; none until the first snapshot arrives.
function usePluginBadges(): readonly PluginBadge[] {
  const trpc = useTRPC();
  const badges = useSubscription(trpc.plugins.badges.subscriptionOptions());
  useResubscribeOnReconnect(badges);

  return badges.data ?? noBadges;
}

// The counts every rail tile and drawer row badge is drawn from, live from the Server.
export function useSectionBadgeCounts(): Required<SectionBadgeCounts> {
  const { attention, scheduledAttention } = useAttentionCounts();

  return {
    attentionCount: attention,
    scheduledAttentionCount: scheduledAttention,
    pluginBadges: usePluginBadges(),
  };
}

// Whether any Session needs attention, which ☰ marks with a dot or badge on a narrow root.
export const useNeedsAttention = (): boolean =>
  useAttentionCounts().attention > 0;
