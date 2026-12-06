import type { SessionUpdate, ToolKind } from '@repo/contracts';
import { acpToolCallRowId } from './acp/tools';
import type {
  FeedContext,
  FeedEvent,
  FeedInternalEvent,
} from './feed-machine-types';

type AcpUpdate = Extract<FeedEvent, { type: 'feed.acpUpdate' }>;

// Tool kinds that only look; every other kind, a shell command among them, may have changed the Checkout.
const lookingKinds = new Set<ToolKind>([
  'read',
  'search',
  'think',
  'fetch',
  'switch_mode',
]);

const mayWrite = (row: SessionUpdate): boolean =>
  row.sessionUpdate === 'tool_call_update' &&
  !lookingKinds.has(row.kind ?? 'other');

const isSettledWriteRow = (row: SessionUpdate | undefined): boolean =>
  row !== undefined && mayWrite(row) && row.state === 'settled';

const settledWrite = (
  event: AcpUpdate,
  rows: FeedContext['rows'] | undefined,
): boolean => {
  const update = event.update;

  if (update.sessionUpdate !== 'tool_call_update') return false;

  return isSettledWriteRow(
    rows?.[acpToolCallRowId(event.acpSessionId, update.toolCallId)],
  );
};

// The Checkout's totals are read again as soon as a Tool call that may have written it settles, not only when the Turn ends.
export const settledWriteRefresh = (
  event: AcpUpdate,
  rows: FeedContext['rows'] | undefined,
): FeedInternalEvent[] =>
  settledWrite(event, rows) ? [{ type: 'feed.refreshChanges' }] : [];
