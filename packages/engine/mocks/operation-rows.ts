import type { FeedSubscribeOutput, ToolCallUpdate } from '@repo/contracts';

export async function nextOperationRow(
  events: AsyncIterable<FeedSubscribeOutput>,
  name: string,
  except: string,
): Promise<ToolCallUpdate> {
  for await (const event of events) {
    const row = operationRow(event, name, except);

    if (row) return row;
  }

  throw new Error('The Feed closed before the Operation row');
}

function operationRow(
  event: FeedSubscribeOutput,
  name: string,
  except: string,
): ToolCallUpdate | undefined {
  if (event.type !== 'row.upsert') return;

  return toolRow(event.row, name, except);
}

const toolRow = (
  row: Extract<FeedSubscribeOutput, { type: 'row.upsert' }>['row'],
  name: string,
  except: string,
): ToolCallUpdate | undefined => {
  if (row.sessionUpdate !== 'tool_call_update') return;

  return row.name === name && row.toolCallId !== except ? row : undefined;
};
