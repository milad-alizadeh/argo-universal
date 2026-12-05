import type { ToolCallUpdate } from '@repo/contracts';
import { isArgoMcpServer } from '@repo/contracts/product-identity';
import { z } from 'zod';

const ServerDisplayName = z.string().trim().min(1);

const WrappedCall = z.object({
  server: z.string().min(1),
  tool: z.string().min(1),
  arguments: z.unknown(),
  serverDisplayName: z.unknown().optional(),
});

type McpCall = z.infer<typeof WrappedCall>;

function decodeMcpToolCall(row: ToolCallUpdate): McpCall | undefined {
  const wrapped = WrappedCall.safeParse(row.rawInput).data;

  if (wrapped && matchesWrappedCall(row, wrapped)) return wrapped;

  // Claude can send a formatted title while retaining its encoded MCP name.
  const [server, tool] = row.title.split(': ');

  if (
    !server ||
    !tool ||
    (row.name !== tool && row.name !== `mcp__${server}__${tool}`) ||
    row.title !== `${server}: ${tool}`
  )
    return undefined;

  return { server, tool, arguments: row.rawInput };
}

function matchesWrappedCall(
  row: ToolCallUpdate,
  { server, tool }: McpCall,
): boolean {
  return (
    row.name === tool ||
    row.name === `${server}: ${tool}` ||
    row.title === `mcp.${server}.${tool}` ||
    row.title === `${server}: ${tool}`
  );
}

const decoded = new WeakMap<ToolCallUpdate, McpCall | null>();

export function mcpToolCall(row: ToolCallUpdate): McpCall | undefined {
  const previous = decoded.get(row);

  if (previous !== undefined) return previous ?? undefined;
  const call = decodeMcpToolCall(row);

  decoded.set(row, call ?? null);

  return call;
}

const serverSuffix =
  /[-_](?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-f0-9]{8,}|\d+)$/i;

function readableName(name: string): string {
  const words = name
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replaceAll(/[-_]+/g, ' ');

  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function mcpToolTitle(row: ToolCallUpdate): string | undefined {
  const call = mcpToolCall(row);

  if (!call) return undefined;

  if (isArgoMcpServer(call.server)) return 'Argo Operation';

  const displayName =
    ServerDisplayName.safeParse(call.serverDisplayName).data ??
    ServerDisplayName.safeParse(row._meta?.acp?.serverDisplayName).data;

  const server =
    displayName ?? readableName(call.server.replace(serverSuffix, ''));

  return `${server} · ${readableName(call.tool)}`;
}

const paired = new WeakMap<
  ToolCallUpdate,
  { identity: string; row: ToolCallUpdate }
>();

const pairedIdentities = new WeakMap<ToolCallUpdate, string>();

export function withMcpToolIdentity(
  row: ToolCallUpdate,
  source: ToolCallUpdate,
): ToolCallUpdate {
  const identity = mcpToolIdentity(source);

  if (!identity) return row;
  const previous = paired.get(row);

  if (previous?.identity === identity) return previous.row;
  const next = { ...row };

  paired.set(row, { identity, row: next });
  pairedIdentities.set(next, identity);

  return next;
}

export function mcpToolIdentity(row: ToolCallUpdate): string | undefined {
  return pairedIdentities.get(row) ?? rawMcpToolIdentity(row);
}

function rawMcpToolIdentity(row: ToolCallUpdate): string | undefined {
  const call = mcpToolCall(row);

  return call && `${call.server}: ${call.tool}`;
}
