import { usageWindowRank } from '@repo/contracts';
import type { UsageLimit } from './status';

/*
 * The limit the plus sheet's Usage row shows: the one with the shortest window, since Agents and providers report
 * different limits in different orders (owner, 2026-12-17). Limits of the same window keep the order they came in,
 * the most used first.
 */
export function shortestWindowLimit(
  limits: readonly UsageLimit[],
): UsageLimit | undefined {
  const [first, ...rest] = limits;

  if (!first) return;

  return rest.reduce(
    (shortest, limit) =>
      usageWindowRank(shortest.window) <= usageWindowRank(limit.window)
        ? shortest
        : limit,
    first,
  );
}
