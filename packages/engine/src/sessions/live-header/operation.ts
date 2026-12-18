import type { ToolCallUpdate } from '@repo/contracts';
import { operations } from '@repo/contracts/operations';
import { isArgoMcpServer } from '@repo/contracts/product-identity';
import { z } from 'zod';

const genericLabel = 'Argo Operation';

const labels = new Map<string, string>(
  Object.values(operations).map(({ id, label }) => [id, label]),
);

const RunInput = z.object({ id: z.string() });

// codex-acp wraps the call's arguments with its server and tool.
const WrappedInput = z.object({ arguments: RunInput });

function operationId(tool: ToolCallUpdate): string | undefined {
  return (
    WrappedInput.safeParse(tool.rawInput).data?.arguments.id ??
    RunInput.safeParse(tool.rawInput).data?.id
  );
}

// An Agent's call of Argo's own MCP tools, titled `<server>: <tool>`, reads as the Operation it runs.
export function argoOperationText(tool: ToolCallUpdate): string | undefined {
  const [server, name] = tool.title.split(': ');

  if (!server || !name || !isArgoMcpServer(server)) return undefined;

  return labels.get(operationId(tool) ?? '') ?? genericLabel;
}
