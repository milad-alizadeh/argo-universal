import type { UsageLimit, UsageWindow } from './status';

const windowOrder: Record<UsageWindow, number> = {
  five_hour: 0,
  day: 1,
  week: 2,
  month: 3,
  other: 4,
};

const windowRank = (limit: UsageLimit): number =>
  windowOrder[limit.window ?? 'other'];

/*
 * The limit the plus sheet's Usage row shows: the one with the shortest window, since Agents and providers report
 * different limits in different orders (owner, 2026-12-17). Limits of the same window keep the order they came in,
 * the most used first.
 */
export function shortestWindowLimit(
  limits: readonly UsageLimit[],
): UsageLimit | undefined {
  return limits.reduce<UsageLimit | undefined>(
    (shortest, limit) =>
      shortest && windowRank(shortest) <= windowRank(limit) ? shortest : limit,
    undefined,
  );
}
