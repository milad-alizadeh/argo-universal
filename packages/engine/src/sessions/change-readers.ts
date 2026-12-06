import type {
  SessionChangesInput,
  SessionChangesOutput,
  SessionDiffInput,
  SessionDiffOutput,
} from '@repo/contracts';
import {
  readChangedFiles,
  readFileDiff,
  type ChangesSelection,
} from '@repo/git';
import { TRPCError } from '@trpc/server';
import { sessionChangesSelection } from './changes-selection';
import type { SessionSources } from './session-sources';

type ChangeSources = Pick<
  SessionSources,
  'readSession' | 'database' | 'baseBranch'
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

export const readSessionChanges = async (
  sources: ChangeSources,
  input: SessionChangesInput,
): Promise<SessionChangesOutput> =>
  readChangedFiles(await selection(sources, input), input);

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
