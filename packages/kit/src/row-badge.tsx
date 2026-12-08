import type { KitSchemaProps } from '@repo/contracts/kit-props';
import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '#kit/utils';
import { CountBadge } from '#primitives/status/count-badge';
import { StatusDot } from '#primitives/status/status-dot';
import { listPlaceFacts, useListPlace } from './list-place';

interface BadgeProps {
  badge?: KitSchemaProps['ListItem']['badge'];
  // Replaces the corner offset, for a host whose bounds would clip a badge hanging outside them.
  className?: string;
}

type RowBadge = Exclude<NonNullable<BadgeProps['badge']>, number>;

// A Row badge at the top-end corner of the view it sits in, such as a row's leading icon or a header button.
export function ItemBadge({ badge, className }: BadgeProps): ReactNode {
  if (badge === undefined) return null;

  return (
    <View className={cn('absolute -right-1 -top-1', className)}>
      {renderRowBadge(badge)}
    </View>
  );
}

function renderRowBadge(badge: NonNullable<BadgeProps['badge']>): ReactElement {
  if (typeof badge === 'number') return <CountBadge badge={{ count: badge }} />;

  if (badge.kind === 'count')
    return <CountBadge badge={{ count: badge.count, label: badge.label }} />;

  return <RowStatus badge={badge} />;
}

function RowStatus({
  badge,
}: {
  badge: Extract<RowBadge, { kind: 'status' }>;
}): ReactElement {
  return (
    <View className="rounded-full bg-card p-0.5">
      <StatusDot
        tone={badge.tone}
        pulse={badge.pulse}
        accessibilityLabel={badge.label}
      />
    </View>
  );
}

export function hasBadge(badge: BadgeProps['badge']): boolean {
  return badge !== undefined && hasBadgeContent(badge);
}

function hasBadgeContent(badge: NonNullable<BadgeProps['badge']>): boolean {
  if (typeof badge === 'number') return badge > 0;

  return badge.kind !== 'count' || badge.count > 0;
}

/*
 * A sidebar row's status is the kit's status dot at its default size before its value, not a badge on its icon: every
 * status dot stands first, as a Server's does before its name.
 */
export function sidebarStatus(badge: BadgeProps['badge']): ReactNode {
  if (typeof badge !== 'object' || badge.kind !== 'status') return undefined;

  return (
    <StatusDot
      tone={badge.tone}
      pulse={badge.pulse}
      accessibilityLabel={badge.label}
    />
  );
}

// A sidebar row draws its status before its value, so its icon carries no badge.
export function useLeadingBadge(
  badge: BadgeProps['badge'],
): BadgeProps['badge'] {
  return listPlaceFacts(useListPlace()).sidebar ? undefined : badge;
}
