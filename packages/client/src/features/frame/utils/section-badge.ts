import type { PluginBadge } from '@repo/contracts/plugins/runtime';
import type { BadgeCount } from '@repo/kit/badge-count';
import {
  isPluginSection,
  pluginSectionId,
  type Section,
} from '../../../lib/product/navigation/sections';
import { attentionBadge, sectionAttentionCount } from './attention-badge';

// The counts every rail tile and drawer row badge is drawn from.
export interface SectionBadgeCounts {
  // Every Session that needs input or is Unread.
  attentionCount: number;
  // Those of them that Scheduled lists; none when left out.
  scheduledAttentionCount?: number;
  // Each Plugin nav item's own count.
  pluginBadges?: readonly PluginBadge[];
}

const pluginBadgeCount = (
  section: Section,
  badges: readonly PluginBadge[],
): number =>
  badges.find(({ pluginId, id }) => pluginSectionId(pluginId, id) === section)
    ?.count ?? 0;

// What a section's rail tile and drawer row count: the Sessions it lists that need attention for Sessions and Scheduled, the nav item's own `argo.nav.badge` for a Plugin's, none for the rest.
export function sectionBadge(
  section: Section,
  counts: SectionBadgeCounts,
): BadgeCount {
  if (isPluginSection(section))
    return { count: pluginBadgeCount(section, counts.pluginBadges ?? []) };

  return attentionBadge(
    sectionAttentionCount(section, {
      attention: counts.attentionCount,
      scheduledAttention: counts.scheduledAttentionCount ?? 0,
    }),
  );
}
