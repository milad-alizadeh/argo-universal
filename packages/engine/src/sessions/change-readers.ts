import type {
  SessionChangesInput,
  SessionChangesOutput,
  SessionDiffInput,
  SessionDiffOutput,
} from '@repo/contracts';
import {
  followsBaseBranch,
  readChangedFiles,
  readFileDiff,
  type ChangesSelection,
} from '@repo/git';
import { TRPCError } from '@trpc/server';
import { sessionChangesSelection } from './changes-selection';
import { storeSessionChanges } from './session-changes';
import type { SessionSources } from './session-sources';

type ChangeSources = Pick<
  SessionSources,
  'readSession' | 'database' | 'baseBranch' | 'findFeed' | 'findWriter'
>;

const selection = (
  sources: ChangeSources,
  input: SessionChangesInput | SessionDiffInput,
): Promise<ChangesSelection> =>
  sessionChangesSelection(
    sources,
    { ...sources.readSession(input.sessionId), sessionId: input.sessionId },
    input.comparison,
  );

/*
 * The Session's totals are one value: a reading of the default comparison here becomes what the Session list row and
 * the Session's header show, so the row never disagrees with the Changes the person has open.
 */
function shareTotals(
  sources: ChangeSources,
  sessionId: string,
  summary: SessionChangesOutput['summary'],
): void {
  storeSessionChanges(
    { database: sources.database, writer: sources.findWriter() },
    sessionId,
    summary,
  );
  sources.findFeed(sessionId)?.send({ type: 'feed.changesRead', summary });
}

export async function readSessionChanges(
  sources: ChangeSources,
  input: SessionChangesInput,
): Promise<SessionChangesOutput> {
  const changes = await readChangedFiles(
    await selection(sources, input),
    input,
  );

  // Every page carries the whole comparison's totals; the first one shares them.
  if (followsBaseBranch(input.comparison) && !input.cursor)
    shareTotals(sources, input.sessionId, changes.summary);

  return changes;
}

const missingDiff = (path: string): TRPCError =>
  new TRPCError({ code: 'NOT_FOUND', message: `No changed file ${path}` });

export async function readSessionDiff(
  sources: ChangeSources,
  input: SessionDiffInput,
): Promise<SessionDiffOutput> {
  const diff = await readFileDiff(
    { ...(await selection(sources, input)), path: input.path },
    input,
  );

  if (!diff) throw missingDiff(input.path);

  return {
    file: diff.file,
    patch: { format: 'git_patch', text: diff.patch },
    nextCursor: diff.nextCursor,
  };
}
