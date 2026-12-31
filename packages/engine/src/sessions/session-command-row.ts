import { commandFeedRow, type CommandRun } from '../feed';
import type { SessionHandlerSources } from './session-sources';

type CommandRowSources = Pick<SessionHandlerSources, 'findFeed'>;

/*
 * The row of a command a person pressed Play on, written while it runs and again when it ends.
 * A command only runs in an open Session's Checkout, so there is always a Feed to write to; a
 * Session closed under a running command simply keeps the row as its last write left it.
 */
export function writeSessionCommandRow(
  sources: CommandRowSources,
  sessionId: string,
  run: CommandRun,
): void {
  sources.findFeed(sessionId)?.send({
    type: 'feed.change',
    turnId: null,
    change: { type: 'upsert', update: commandFeedRow(run) },
  });
}
