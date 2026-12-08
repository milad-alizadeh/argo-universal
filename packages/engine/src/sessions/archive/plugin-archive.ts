import type { SessionArchiveOutput } from '@repo/contracts';
import { hasUncommittedFiles } from '@repo/git';
import { TRPCError } from '@trpc/server';
import {
  hasFeedRow,
  writeSessionNotice,
  type NoticeSources,
} from '../session-notice';
import { archiveSession, requireArchivable } from './archive-commands';

type PluginArchiveSources = Parameters<typeof archiveSession>[0] &
  NoticeSources;

// The Plugin whose archive this is, as the Feed names it.
export type ArchivingPlugin = { pluginId: string; title: string };

// One Notice per Plugin per Session: the Plugin asks again on every Watch, and the person needs telling once.
async function noticeUncommitted(
  sources: PluginArchiveSources,
  sessionId: string,
  { pluginId, title }: ArchivingPlugin,
): Promise<void> {
  const id = `plugin-archive-uncommitted:${pluginId}`;

  if (hasFeedRow(sources.database, sessionId, id)) return;

  await writeSessionNotice(sources, {
    sessionId,
    notice: {
      id,
      sessionUpdate: 'notice',
      state: 'settled',
      severity: 'warning',
      title: 'Session could not be archived',
      description: `${title} could not archive this Session because its Checkout has uncommitted files. Commit or discard them, and ${title} archives it on its next check.`,
    },
  });
}

// Archiving removes a worktree, so only a Session on its own worktree can lose files; one on another Checkout keeps them.
async function requireNothingUncommitted(
  sources: PluginArchiveSources,
  sessionId: string,
  plugin: ArchivingPlugin,
): Promise<void> {
  const { checkout } = sources.readSession(sessionId);

  if (
    checkout.type !== 'worktree' ||
    !(await hasUncommittedFiles(checkout.path))
  )
    return;

  await noticeUncommitted(sources, sessionId, plugin);

  throw new TRPCError({
    code: 'CONFLICT',
    message: `Session ${sessionId} has uncommitted files in its Checkout; commit or discard them before archiving`,
  });
}

/*
 * A Plugin's archive, refused beside the Turn that runs while the Checkout has uncommitted files, so no Plugin can
 * lose a person's unsaved work (ADR-0055). One `git status` per call; the App's own archive does not ask. The first
 * refusal for uncommitted files puts one Notice in the Feed. A Session already archived, such as one the person
 * archived first, is done: a refusal would have the Plugin ask again on every Watch (#2470).
 */
export async function archiveSessionFromPlugin(
  sources: PluginArchiveSources,
  sessionId: string,
  plugin: ArchivingPlugin,
): Promise<SessionArchiveOutput> {
  if (sources.readSession(sessionId).archivedAt !== null) return {};

  requireArchivable(sources, sessionId);
  await requireNothingUncommitted(sources, sessionId, plugin);

  return archiveSession(sources, sessionId);
}
