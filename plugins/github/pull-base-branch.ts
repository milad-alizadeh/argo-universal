import type { SessionComparisonItem } from '@argo/plugin-kit';
import type { LinkRead } from './pull-changes';
import type { PullInfo } from './pull-info';

type Read = LinkRead & { pull: { data: PullInfo } };

const wasRead = (read: LinkRead): read is Read => read.pull.data !== undefined;

const isOpen = ({ pull }: Read): boolean => pull.data.stage === 'open';

const isMerged = ({ pull }: Read): boolean => pull.data.stage === 'merged';

/*
 * Earlier merges first; one whose merge time was never read counts as earliest. The sort is stable, so of two merged at
 * once the later attached comes last.
 */
const byMergeTime = (first: Read, second: Read): number =>
  (first.pull.data.mergedAt ?? '').localeCompare(
    second.pull.data.mergedAt ?? '',
  );

/*
 * The pull request whose base a Session's Changes are compared against: the open one, the latest attached when several
 * are; else the most recently merged, so a merged Session still counts against the branch it merged into. One closed
 * without merging, or never read, names nothing, and the Project's main branch stands.
 */
function chosen(reads: readonly LinkRead[]): Read | undefined {
  const known = reads.filter(wasRead);

  return (
    known.findLast(isOpen) ??
    known.filter(isMerged).toSorted(byMergeTime).at(-1)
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
