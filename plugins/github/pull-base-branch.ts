import type { SessionComparisonItem } from '@argo/plugin-kit';
import type { LinkRead } from './pull-changes';
import type { PullInfo } from './pull-info';

type Read = LinkRead & { pull: { data: PullInfo } };

const wasRead = (read: LinkRead): read is Read => read.pull.data !== undefined;

/*
 * The pull request whose base a Session's Changes are compared against: the open one, or the latest attached when none
 * is open, so a Session whose pull request merged still counts against the branch it merged into. When several are
 * open the latest attached stands. One never read has no base to name.
 */
function chosen(reads: readonly LinkRead[]): Read | undefined {
  const known = reads.filter(wasRead);

  return (
    known.findLast(({ pull }) => pull.data.stage === 'open') ?? known.at(-1)
  );
}

// Each Session's base branch, from the record alone: Argo asks whenever it reads Changes, so this never reads GitHub (ADR-0052).
export function baseBranchBySession(
  reads: readonly LinkRead[],
): Record<string, SessionComparisonItem[]> {
  const bySession = Object.groupBy(reads, ({ link }) => link.sessionId);

  return Object.fromEntries(
    Object.entries(bySession).flatMap(([sessionId, group]) => {
      const read = chosen(group ?? []);

      return read ? [[sessionId, [{ branch: read.pull.data.base }]]] : [];
    }),
  );
}
