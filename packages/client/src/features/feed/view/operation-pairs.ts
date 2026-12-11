import type {
  SessionSnapshot,
  SessionUpdate,
  ToolCallUpdate,
} from '@repo/contracts';
import { withMcpToolIdentity } from './mcp-tool-call';
import {
  agentOperationCall,
  isEngineRow,
  OperationParams,
} from './operation-call';

const isToolCall = (row: SessionUpdate): row is ToolCallUpdate =>
  row.sessionUpdate === 'tool_call_update';

const sortedEntries = (params: OperationParams): [string, unknown][] =>
  Object.entries(params).sort(([first], [second]) =>
    first.localeCompare(second),
  );

// The same params in any key order name one call.
const callKey = (
  row: ToolCallUpdate,
  id: string,
  params: OperationParams,
): string =>
  JSON.stringify([row.sessionId, row.turnId, id, sortedEntries(params)]);

function engineRowsByCall(
  rows: readonly SessionUpdate[],
): Map<string, ToolCallUpdate[]> {
  const counts = new Map<string, ToolCallUpdate[]>();

  for (const row of rows) {
    if (!isToolCall(row) || !isEngineRow(row) || !row.name) continue;

    const key = callKey(
      row,
      row.name,
      OperationParams.safeParse(row.rawInput).data ?? {},
    );

    const calls = counts.get(key);

    if (calls) calls.push(row);
    else counts.set(key, [row]);
  }

  return counts;
}

// The key of an Agent call, unless it is the one a Permission request is waiting on: only that row carries the request.
function agentCallKey(
  row: ToolCallUpdate,
  snapshot: SessionSnapshot,
): string | undefined {
  if (row.toolCallId === snapshot.pendingPermission?.toolCallId)
    return undefined;
  const call = agentOperationCall(row);

  return call && callKey(row, call.id, call.params);
}

/*
 * An Operation call is stored twice: the Agent's own Tool call and the Engine's row for the
 * Operation it ran. The Feed draws the Engine's, which carries the Operation's name and result, so
 * an Agent call is left out once an Engine row of the same Turn names the same Operation and params.
 */
export function withoutRecordedAgentCalls(
  rows: readonly SessionUpdate[],
  snapshot: SessionSnapshot,
): readonly SessionUpdate[] {
  const unmatched = engineRowsByCall(rows);

  if (!unmatched.size) return rows;

  const paired = new Map<SessionUpdate, SessionUpdate>();

  const takesEngineRow = (row: SessionUpdate): boolean => {
    if (!isToolCall(row)) return false;
    const key = agentCallKey(row, snapshot);
    const engine = key ? unmatched.get(key)?.pop() : undefined;

    if (!engine) return false;
    paired.set(engine, withMcpToolIdentity(engine, row));

    return true;
  };

  const shown = rows.filter((row) => !takesEngineRow(row));

  return shown.map((row) => paired.get(row) ?? row);
}
