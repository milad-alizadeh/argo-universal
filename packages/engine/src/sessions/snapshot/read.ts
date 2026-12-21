import type { SessionGetInput, SessionGetOutput } from '@repo/contracts';
import { readSessionChanges } from '../session-changes';
import type { HandlerSources } from '../session-sources';
import {
  readEarlierAccount,
  sessionAccountHome,
  withEarlierAccount,
} from './earlier-account';
import { SessionSnapshotReader } from './reader';

type SnapshotSources = HandlerSources<
  'database' | 'findFeed' | 'findWriter' | 'baseBranch',
  'session' | 'runtimeDirectory'
>;

export function createSessionSnapshotReader(
  sources: SnapshotSources,
): (input: SessionGetInput) => Promise<SessionGetOutput> {
  const reader = new SessionSnapshotReader(sources);

  return ({ sessionId }): Promise<SessionGetOutput> =>
    readCurrentSnapshot(sources, reader, sessionId);
}

async function readCurrentSnapshot(
  sources: SnapshotSources,
  reader: SessionSnapshotReader,
  sessionId: string,
): Promise<SessionGetOutput> {
  const actor = sources.open.session(sessionId);
  const read = reader.read(sessionId, actor).snapshot;

  const snapshot = withEarlierAccount(
    read,
    await readEarlierAccount(sources.open.runtimeDirectory, {
      agent: read.agent,
      accountHome: sessionAccountHome(sources, sessionId, actor),
    }),
  );

  if (sources.findFeed(sessionId)) return snapshot;

  return withStoredChanges(sources, { sessionId, snapshot });
}

async function withStoredChanges(
  sources: SnapshotSources,
  { sessionId, snapshot }: { sessionId: string; snapshot: SessionGetOutput },
): Promise<SessionGetOutput> {
  try {
    const changes = await readSessionChanges(
      {
        database: sources.database,
        writer: sources.findWriter(),
        baseBranch: sources.baseBranch,
      },
      sessionId,
      snapshot,
    );

    return { ...snapshot, changes };
  } catch (error) {
    console.error(`Session ${sessionId}: stored Checkout totals unread`, error);

    return snapshot;
  }
}
