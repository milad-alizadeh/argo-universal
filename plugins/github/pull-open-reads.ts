import type { Argo } from '@argo/plugin-kit';
import type { AutoMergeInfo, MergeSettings } from './pull-automation';
import type { AutomationReads } from './pull-automation-reads';
import type { CommentInfo, CommentsReads } from './pull-comments';
import type { PullInfo } from './pull-info';
import { known, withData, type Known } from './pull-known';
import type { PullKey } from './pull-store';

type Source = {
  reads: AutomationReads & CommentsReads;
  readState: Argo['queries']['readState'];
};

const readSettings = (
  { readState, reads }: Source,
  { projectId, repository }: PullKey,
): Promise<Known<MergeSettings>> =>
  known(() =>
    readState(reads.mergeSettings({ projectId, repository }), { projectId }),
  );

const readComments = (
  { readState, reads }: Source,
  { projectId, repository, number }: PullKey,
): Promise<Known<CommentInfo[]>> =>
  known(() =>
    readState(reads.comments({ projectId, repository, number }), {
      projectId,
    }),
  );

/*
 * What only an Open pull request has, and why: its auto-merge, read with the pull request itself, and its repository's
 * merge settings, since only an Open one can auto-merge; and its review comments, which Auto-fix prompts about. Each
 * answer's type comes from its read, so the compiler checks every name.
 */
export type OpenReads = {
  autoMerge?: Known<AutoMergeInfo>;
  settings?: Awaited<ReturnType<typeof readSettings>>;
  comments?: Awaited<ReturnType<typeof readComments>>;
};

// A Merged or Closed pull request is never asked.
export async function readOpenOnly(
  source: Source,
  link: PullKey,
  pull: PullInfo,
): Promise<OpenReads> {
  if (pull.stage !== 'open') return {};

  const [settings, comments] = await Promise.all([
    readSettings(source, link),
    readComments(source, link),
  ]);

  return { autoMerge: withData(pull.autoMerge), settings, comments };
}
