import type { ToolCallUpdate } from '@repo/contracts';
import { z } from 'zod';
import { mcpToolCall } from './mcp-tool-call';
import { agentOperationCall } from './operation-call';

// One argument or result value, labelled for a person rather than a parser.
export interface CallField {
  label: string;
  value: string;
}

// Initialisms a key names, written as a person writes them.
const initialisms = new Set(['id', 'udid', 'url', 'uri', 'api', 'json', 'pr']);

const words = (key: string): string[] =>
  key
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());

const shownWord = (word: string): string =>
  initialisms.has(word) ? word.toUpperCase() : word;

// `sessionId` reads "Session", `udid` "UDID": a trailing id names what it points to.
export function fieldLabel(key: string): string {
  const all = words(key);
  const kept = all.length > 1 && all.at(-1) === 'id' ? all.slice(0, -1) : all;
  const label = kept.map(shownWord).join(' ');

  return label.charAt(0).toUpperCase() + label.slice(1);
}

// What a call is given and returns arrives as JSON; each is parsed here, once, at the edge of this view.
const Json = z.json();

type Json = z.infer<typeof Json>;

const Fields = z.record(z.string(), Json);

type Fields = z.infer<typeof Fields>;

const fieldValue = (value: Json): string =>
  typeof value === 'string' ? value : JSON.stringify(value);

const fieldList = (record: Fields): CallField[] =>
  Object.entries(record).map(([key, item]) => ({
    label: fieldLabel(key),
    value: fieldValue(item),
  }));

// What the call was asked to do: an Operation's params, an MCP tool's arguments, else its raw input.
function callArguments(row: ToolCallUpdate): Fields | undefined {
  const operation = agentOperationCall(row);

  return Fields.safeParse(
    operation
      ? operation.params
      : (mcpToolCall(row)?.arguments ?? row.rawInput),
  ).data;
}

export function callFields(row: ToolCallUpdate): CallField[] {
  const args = callArguments(row);

  return args ? fieldList(args) : [];
}

const Message = z.union([
  z.object({ error: z.string() }),
  z.object({ message: z.string() }),
]);

// A failed call's error, as the sentence the Server or tool wrote.
export function callError(row: ToolCallUpdate): string | undefined {
  if (row.status !== 'failed' || row.rawOutput == null) return undefined;
  const output = row.rawOutput;

  if (typeof output === 'string') return output;

  const message = Message.safeParse(output).data;

  if (message) return 'error' in message ? message.error : message.message;

  return JSON.stringify(output, null, 2);
}

// A string result that is itself JSON, as many tools return theirs.
function jsonText(text: string): Json | undefined {
  try {
    return Json.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

export type CallResult = { fields: CallField[] } | { text: string };

// What a call returned: an object as fields, anything else as wrapped text.
export function resultFields(row: ToolCallUpdate): CallResult | undefined {
  const output = row.rawOutput;

  if (output == null || row.status === 'failed') return undefined;

  const value =
    typeof output === 'string' ? (jsonText(output) ?? output) : output;

  const fields = Fields.safeParse(value).data;

  if (fields) return { fields: fieldList(fields) };

  return {
    text: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
  };
}
