import type { SessionCounts } from '@repo/contracts';
import type { BadgeCount } from '@repo/kit/badge-count';
import type { Section } from '../../../lib/product/navigation/sections';

function badgeLabel(attentionCount: number): string {
  const sessions = attentionCount === 1 ? 'Session needs' : 'Sessions need';

  return `${attentionCount} ${sessions} attention`;
}

export type AttentionCounts = Pick<
  SessionCounts,
  'attention' | 'scheduledAttention'
>;

// A section's badge for the Sessions it lists that need input or are Unread.
export function attentionBadge(attentionCount: number): BadgeCount {
  return { count: attentionCount, label: badgeLabel(attentionCount) };
}

// Each Session counts where it is listed: a task's Sessions in Scheduled, every other in Sessions; other sections show none.
export function sectionAttentionCount(
  section: Section,
  { attention, scheduledAttention }: AttentionCounts,
): number {
  if (section === 'sessions') return attention - scheduledAttention;

  return section === 'scheduled' ? scheduledAttention : 0;
}
