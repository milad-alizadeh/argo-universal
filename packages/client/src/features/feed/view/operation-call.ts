import type { ToolCallUpdate } from '@repo/contracts';
import type { IconName } from '@repo/contracts/kit-symbols';
import {
  discoveryOperation,
  operationFeedRowId,
  operations,
} from '@repo/contracts/operations';
import {
  defaultPluginOperationIcon,
  splitPluginOperationId,
} from '@repo/contracts/plugins/plugin-operations';
import { isArgoMcpServer } from '@repo/contracts/product-identity';
import { z } from 'zod';
import { mcpToolCall } from './mcp-tool-call';

export interface OperationPresentation {
  label: string;
  icon: IconName;
}

export const genericArgoOperation: OperationPresentation = {
  label: 'Argo Operation',
  icon: 'tool',
};

const presentations = new Map<string, OperationPresentation>([
  ...Object.entries(operations),
  [discoveryOperation.id, discoveryOperation],
]);

const ExactTarget = z.object({ id: z.string() });

const McpTool = z.enum(['operation_run', 'operation_list']);

function mcpCall(
  row: ToolCallUpdate,
): { tool: z.infer<typeof McpTool>; arguments: unknown } | undefined {
  const call = mcpToolCall(row);

  if (call && !isArgoMcpServer(call.server)) return undefined;
  const tool = McpTool.safeParse(call?.tool ?? row.name).data;

  return tool
    ? { tool, arguments: call ? call.arguments : row.rawInput }
    : undefined;
}

// A paired Engine row can describe an Agent call while the ACP title stays available in its details.
const presentedOperations = new WeakMap<
  ToolCallUpdate,
  OperationPresentation
>();

export function withOperationPresentation(
  row: ToolCallUpdate,
  presentation: OperationPresentation,
): ToolCallUpdate {
  const next = { ...row };

  presentedOperations.set(next, presentation);

  return next;
}

const identities = new WeakMap<ToolCallUpdate, { id: string | undefined }>();

export function calledOperation(row: ToolCallUpdate): string | undefined {
  const previous = identities.get(row);

  if (previous) return previous.id;
  const id = operationIdentity(row);

  identities.set(row, { id });

  return id;
}

export const OperationParams = z.record(z.string(), z.unknown());

export type OperationParams = z.infer<typeof OperationParams>;

const RunCall = z.object({
  id: z.string(),
  params: OperationParams.optional(),
});

// Whether a row is the Engine's own for an Operation call, not the Agent's.
export const isEngineRow = (row: ToolCallUpdate): boolean =>
  row.id === operationFeedRowId(row.toolCallId);

// The Operation an Agent's operation_run call names and the params it passes.
export function agentOperationCall(
  row: ToolCallUpdate,
): { id: string; params: OperationParams } | undefined {
  if (isEngineRow(row)) return undefined;
  const call = mcpCall(row);

  if (call?.tool !== 'operation_run') return undefined;
  const run = RunCall.safeParse(call.arguments);

  return run.success
    ? { id: run.data.id, params: run.data.params ?? {} }
    : undefined;
}

export function isOperationDiscovery(row: ToolCallUpdate): boolean {
  return (
    row.name === discoveryOperation.id ||
    mcpCall(row)?.tool === 'operation_list'
  );
}

export function argoMcpOperationId(row: ToolCallUpdate): string | undefined {
  const call = mcpCall(row);

  return call && ExactTarget.safeParse(call.arguments).data?.id;
}

function operationIdentity(row: ToolCallUpdate): string | undefined {
  const call = mcpCall(row);

  if (call) return argoMcpOperationId(row);

  return mcpToolCall(row) ? undefined : (discoveryTarget(row) ?? row.name);
}

export function operationPresentation(
  row: ToolCallUpdate,
): OperationPresentation | undefined {
  return (
    presentedOperations.get(row) ??
    recordedOperation(row) ??
    presentations.get(calledOperation(row) ?? '') ??
    (mcpCall(row) ? genericArgoOperation : undefined)
  );
}

export function discoveryTarget(row: ToolCallUpdate): string | undefined {
  return isEngineRow(row) && row.name === discoveryOperation.id
    ? ExactTarget.safeParse(row.rawInput).data?.id
    : undefined;
}

const DiscoveryResult = z.array(
  z.object({ id: z.string(), label: z.string() }),
);

function discoveredOperation(
  row: ToolCallUpdate,
): OperationPresentation | undefined {
  const id = discoveryTarget(row);

  if (id === undefined) return undefined;

  const result = DiscoveryResult.safeParse(row.rawOutput).data?.find(
    (item) => item.id === id,
  );

  return (
    presentations.get(id) ??
    (result
      ? { label: result.label, icon: discoveryOperation.icon }
      : genericArgoOperation)
  );
}

export function recordedOperation(
  row: ToolCallUpdate,
): OperationPresentation | undefined {
  const icon = recordedIcon(row) ?? legacyPluginIcon(row);

  return icon ? { label: row.title, icon } : discoveredOperation(row);
}

const recordedIcon = (row: ToolCallUpdate): IconName | undefined =>
  row._meta?.argo?.operationIcon;

function legacyPluginIcon(row: ToolCallUpdate): IconName | undefined {
  if (row.id !== operationFeedRowId(row.toolCallId)) return undefined;

  return isPluginOperation(row.name) ? defaultPluginOperationIcon : undefined;
}

export function isPluginOperation(name?: string): boolean {
  const id = name ?? '';

  return !presentations.has(id) && splitPluginOperationId(id) !== null;
}
