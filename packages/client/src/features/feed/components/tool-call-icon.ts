import type { ToolCallUpdate } from '@repo/contracts';
import type { IconName } from '@repo/kit/symbols/icon-names';
import { toolCallFacts } from '../view/feed-row-facts';
import { mcpToolSource } from '../view/mcp-tool-source';

const categoryIcons = new Map<string, IconName>([
  ['read', 'read'],
  ['list', 'read'],
  ['search', 'web'],
  ['fetch', 'web'],
  ['execute', 'terminal'],
  ['edit', 'edit'],
  ['delete', 'edit'],
  ['move', 'edit'],
]);

export const toolCallCategory = (row: ToolCallUpdate): string =>
  toolCallFacts(row).actions[0]?.type ?? row.kind;

const categoryIcon = (row: ToolCallUpdate): IconName =>
  categoryIcons.get(toolCallCategory(row)) ?? 'tool';

// Another server's MCP tool is drawn as a package, so it reads apart from the Agent's own tools.
const mcpIcon = (row: ToolCallUpdate): IconName | undefined =>
  mcpToolSource(row)?.argo === false ? 'mcp' : undefined;

export function toolCallIcon(row: ToolCallUpdate): IconName {
  return (
    toolCallFacts(row).operation?.icon ?? mcpIcon(row) ?? categoryIcon(row)
  );
}
