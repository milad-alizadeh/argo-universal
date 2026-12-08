import type { SessionArchiveOutput } from '@repo/contracts';
import { feedRow } from '@repo/db/schema';
import { hasUncommittedFiles } from '@repo/git';
import { TRPCError } from '@trpc/server';
import { and, eq, sql } from 'drizzle-orm';
import { writeSessionNotice, type NoticeSources } from '../session-notice';
import { archiveSession, requireArchivable } from './archive-commands';

type PluginArchiveSources = Parameters<typeof archiveSession>[0] &
  NoticeSources;

// The Session a Plugin archives, and the Plugin's title the Feed names when it is refused.
export type PluginArchive = { sessionId: string; pluginTitle: string };

const storedDescription = (
  { database }: PluginArchiveSources,
  sessionId: string,
  id: string,
): string | undefined =>
  database
    .select({
      description: sql<string>`json_extract(${feedRow.payload}, '$.description')`,
    })
    .from(feedRow)
    .where(and(eq(feedRow.sessionId, sessionId), eq(feedRow.id, id)))
    .get()?.description;

// The Plugin asks again on a later Watch; the Feed says why once, not on every try.
async function noticeRefusal(
  sources: PluginArchiveSources,
  { sessionId, pluginTitle }: PluginArchive,
): Promise<void> {
  const id = `${sessionId}:plugin-archive-uncommitted`;
  const description = `${pluginTitle} could not archive this Session because its Checkout has uncommitted files. Commit or discard them so it can.`;

  if (storedDescription(sources, sessionId, id) === description) return;

  await writeSessionNotice(sources, {
    sessionId,
    notice: {
      id,
      sessionUpdate: 'notice',
      state: 'settled',
      severity: 'warning',
      title: 'Session not archived',
      description,
    },
  });
}

// Archiving removes a worktree, so only a Session on its own worktree can lose files; one on another Checkout keeps them.
async function requireNothingUncommitted(
  sources: PluginArchiveSources,
  request: PluginArchive,
): Promise<void> {
  const { sessionId } = request;
  const { checkout } = sources.readSession(sessionId);

  if (
    checkout.type !== 'worktree' ||
    !(await hasUncommittedFiles(checkout.path))
  )
    return;

  await noticeRefusal(sources, request);

  throw new TRPCError({
    code: 'CONFLICT',
    message: `Session ${sessionId} has uncommitted files in its Checkout; commit or discard them before archiving`,
  });
}

/*
 * A Plugin's archive, refused beside the Turn that runs while the Checkout has uncommitted files, so no Plugin can
 * lose a person's unsaved work (ADR-0055). One `git status` per call; the App's own archive does not ask. A Session
 * already archived, such as one the person archived first, is done: a request would have the Plugin ask again on
 * every Watch (#2470). A request for uncommitted files is also said in the Session's Feed, once for each reason.
 */
export async function archiveSessionFromPlugin(
  sources: PluginArchiveSources,
  request: PluginArchive,
): Promise<SessionArchiveOutput> {
  const { sessionId } = request;

  if (sources.readSession(sessionId).archivedAt !== null) return {};

  requireArchivable(sources, sessionId);
  await requireNothingUncommitted(sources, request);

  return archiveSession(sources, sessionId);
}
