import { SessionNewOutput, type SessionUpdate } from '@repo/contracts';
import { z } from 'zod';
import type {
  FeedStartedSessions,
  FeedViewItem,
  StartedSession,
} from './feed-view';
import { calledOperation } from './operation-call';

const RemoteStart = z.object({ server: z.string().min(1) });

// The Session a finished `session.new` call started; a call still running, failed or stopped names none.
export function startedSession(row: SessionUpdate): StartedSession | undefined {
  if (row.sessionUpdate !== 'tool_call_update') return undefined;

  if (row.status !== 'completed' || calledOperation(row) !== 'session.new')
    return undefined;

  const output = SessionNewOutput.safeParse(row.rawOutput).data;

  if (!output) return undefined;

  const serverId = RemoteStart.safeParse(row.rawInput).data?.server;

  return { sessionId: output.sessionId, row, serverId };
}

export const startedSessionsItem = (
  first: StartedSession,
  ...rest: StartedSession[]
): FeedStartedSessions => ({
  type: 'started_sessions',
  id: first.row.id,
  sessions: [first, ...rest],
});

// A thought draws nothing, so the item stays the last thing drawn with only thoughts after it.
const lastDrawn = (items: readonly FeedViewItem[]): number =>
  items.findLastIndex(({ type }) => type !== 'thought');

/*
 * Appends what the Turn drew before a start (`drawnBefore`), then the start. Sessions started one after another, with
 * nothing drawn between them, join the item before; any other start opens an item of its own.
 */
export function appendStartedSession(
  items: FeedViewItem[],
  drawnBefore: readonly FeedViewItem[],
  started: StartedSession,
): void {
  items.push(...drawnBefore);
  const index = lastDrawn(items);
  const previous = items[index];

  if (previous?.type !== 'started_sessions') {
    items.push(startedSessionsItem(started));

    return;
  }

  const [first, ...rest] = previous.sessions;

  if (first) items[index] = startedSessionsItem(first, ...rest, started);
}
