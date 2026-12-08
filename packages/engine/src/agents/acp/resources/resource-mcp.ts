import { join } from 'node:path';
import type {
  McpServer,
  SystemPrompt,
} from '@agentclientprotocol/sdk/unstable';
import {
  argoInstructionsMarkdown,
  type ArgoInstructionChoices,
} from '@repo/contracts/agents/argo-instructions';
import {
  productName,
  productCompatibility,
  sessionMcpServerName,
} from '@repo/contracts/product-identity';
import type { AcpConnection } from '../connection/connection';
import type {
  EntryKind,
  AcpOpenInput,
  AcpSessionOpening,
  SessionProcessAccess,
  AcpSessionLease,
} from './resource-types';

export async function openResourceSession(
  connection: AcpConnection,
  input: AcpOpenInput,
  entry: EntryKind,
): Promise<AcpSessionLease> {
  const lease = await connection.open(
    withSessionMcp(input, entry, connection.takesSystemPrompt()),
  );

  const argoTools =
    entry.kind === 'private' ? entry.access.argoTools : undefined;

  return { ...lease, connectionKind: entry.kind, argoTools };
}

// A Session with Agent access gets its Argo MCP server and, when the Agent takes one, the Argo instructions as its system prompt (ADR-0053).
function withSessionMcp(
  input: AcpOpenInput,
  entry: EntryKind,
  takesSystemPrompt: boolean,
): AcpOpenInput {
  if (entry.kind === 'shared') return input;

  const choices = { todoList: entry.access.environment.todoList !== false };
  const server = sessionServer(entry.access, sessionId(input), choices);
  const opening = allowArgoTools(appendServer(input.opening, server), server);

  if (!takesSystemPrompt) return { ...input, opening };

  return {
    ...input,
    opening: withArgoInstructions(opening, choices, input.devices),
  };
}

function withArgoInstructions(
  opening: AcpSessionOpening,
  choices: ArgoInstructionChoices,
  devices: string | undefined,
): AcpSessionOpening {
  const instructions = argoInstructionsMarkdown(choices);
  const text = devices ? `${instructions}\n\n${devices}` : instructions;

  const systemPrompt: SystemPrompt = {
    mode: 'append',
    content: [{ type: 'text', text }],
  };

  return withParams(opening, { systemPrompt });
}

function sessionId(input: AcpOpenInput): string {
  if (input.sessionId !== undefined) return input.sessionId;

  throw new Error(`${productName} MCP access requires a Session id`);
}

function appendServer(
  opening: AcpSessionOpening,
  server: McpServer,
): AcpSessionOpening {
  const mcpServers: McpServer[] = [
    ...(opening.params.mcpServers ?? []),
    server,
  ];

  return withParams(opening, { mcpServers });
}

// Claude's tool name for each tool `argo mcp` serves; `mcp__<server>__<tool>` is Claude Code's MCP tool naming.
const argoToolNames = (server: McpServer): string[] =>
  ['operation_list', 'operation_run'].map(
    (tool) => `mcp__${server.name}__${tool}`,
  );

/*
 * claude-agent-acp passes `_meta.claudeCode.options` to the Claude Agent SDK, whose `allowedTools` skip Claude's own approval and auto-mode classifier.
 * Every Operation goes through these two tools, so Claude cannot see an Operation's policy; Argo's policy is the gate, and `ask` Operations still raise Argo's Permission request (ADR-0044).
 * Agents that do not know the key ignore `_meta`.
 */
function allowArgoTools(
  opening: AcpSessionOpening,
  server: McpServer,
): AcpSessionOpening {
  const allowedTools = argoToolNames(server);

  return withParams(opening, {
    _meta: {
      ...opening.params._meta,
      claudeCode: { options: { allowedTools } },
    },
  });
}

function withParams(
  opening: AcpSessionOpening,
  params: {
    mcpServers?: McpServer[];
    systemPrompt?: SystemPrompt;
    _meta?: AcpSessionOpening['params']['_meta'];
  },
): AcpSessionOpening {
  if (opening.method === 'session/new')
    return { method: 'session/new', params: { ...opening.params, ...params } };

  return {
    method: 'session/resume',
    params: { ...opening.params, ...params },
  };
}

const { environment } = productCompatibility;

// What `argo mcp` starts with: where the Server is, the Session's token, and `0` when the person turned the checklist off, so its instruction is left out.
const serverVariables = (
  { token, home }: SessionProcessAccess['environment'],
  choices: ArgoInstructionChoices,
): { name: string; value: string }[] => [
  { name: environment.home, value: home },
  { name: environment.token, value: token },
  ...(choices.todoList ? [] : [{ name: environment.todoList, value: '0' }]),
];

function sessionServer(
  access: SessionProcessAccess,
  id: string,
  choices: ArgoInstructionChoices,
): McpServer {
  return {
    name: sessionMcpServerName(id),
    command: join(
      access.environment.cliDirectory,
      productCompatibility.command,
    ),
    args: ['mcp'],
    env: serverVariables(access.environment, choices),
  };
}
