import type { ToolCallUpdate } from '@repo/contracts';
import { isArgoMcpServer } from '@repo/contracts/product-identity';
import { mcpServerTitle, mcpToolName } from './mcp-tool-call';
import { isEngineRow } from './operation-call';

// Who serves an MCP call, as its row names it after the title.
export interface McpToolSource {
  // Argo's own server, whose calls are titled by the Operation they run.
  argo: boolean;
  // The server in words: "Argo", "Paper"; never its scoped id.
  server: string;
}

export function mcpToolSource(row: ToolCallUpdate): McpToolSource | undefined {
  const name = mcpToolName(row);

  if (!name)
    return isEngineRow(row) ? { argo: true, server: 'Argo' } : undefined;

  if (isArgoMcpServer(name.server)) return { argo: true, server: 'Argo' };

  return { argo: false, server: mcpServerTitle(row) ?? name.server };
}
