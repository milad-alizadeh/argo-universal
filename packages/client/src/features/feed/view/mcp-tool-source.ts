import type { ToolCallUpdate } from '@repo/contracts';
import { isArgoMcpServer } from '@repo/contracts/product-identity';
import { mcpToolName, mcpToolNameText } from './mcp-tool-call';
import { genericArgoOperation, operationPresentation } from './operation-call';

export interface McpToolSource {
  // Who serves the tool: "Argo" for Argo's own, else "MCP tool".
  title: string;
  // The Operation's name for Argo's own; the server and tool for any other.
  name: string;
}

// Argo's own MCP tools read as Argo and the Operation they run, never as their scoped server and tool.
export function mcpToolSource(row: ToolCallUpdate): McpToolSource | undefined {
  const name = mcpToolName(row);

  if (!name) return undefined;

  // Every operation_run and operation_list call has a presentation; any other Argo tool keeps the generic name.
  if (isArgoMcpServer(name.server))
    return {
      title: 'Argo',
      name: (operationPresentation(row) ?? genericArgoOperation).label,
    };

  return { title: 'MCP tool', name: mcpToolNameText(name) };
}
