import { join } from 'node:path';
import type {
  McpServer,
  NewSessionRequest,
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
    withSessionMcp(input, entry, instructionsRoute(connection)),
  );

  const argoTools =
    entry.kind === 'private' ? entry.access.argoTools : undefined;

  return { ...lease, connectionKind: entry.kind, argoTools };
}

const newMethod = 'session/new';

// Where an Agent takes the Argo instructions beside its own system prompt, if anywhere.
type InstructionsRoute = 'systemPrompt' | 'rules' | 'none';

function instructionsRoute(connection: AcpConnection): InstructionsRoute {
  if (connection.takesSystemPrompt()) return 'systemPrompt';

  if (connection.takesSessionRules()) return 'rules';

  return 'none';
}

// A Session with Agent access gets its Argo MCP server and, when the Agent takes them, the Argo instructions in its system prompt (ADR-0053).
function withSessionMcp(
  input: AcpOpenInput,
  entry: EntryKind,
  route: InstructionsRoute,
): AcpOpenInput {
  if (entry.kind === 'shared') return input;

  const choices = { todoList: entry.access.environment.todoList !== false };
  const server = sessionServer(entry.access, sessionId(input), choices);
  const opening = allowArgoTools(appendServer(input.opening, server), server);

  if (route === 'none') return { ...input, opening };

  const text = instructionsText(choices, input.devices);

  return {
    ...input,
    opening:
      route === 'systemPrompt'
        ? withSystemPrompt(opening, text)
        : withRules(opening, text),
  };
}

function instructionsText(
  choices: ArgoInstructionChoices,
  devices: string | undefined,
): string {
  const instructions = argoInstructionsMarkdown(choices);

  return devices ? `${instructions}\n\n${devices}` : instructions;
}

function withSystemPrompt(
  opening: AcpSessionOpening,
  text: string,
): AcpSessionOpening {
  const systemPrompt: SystemPrompt = {
    mode: 'append',
    content: [{ type: 'text', text }],
  };

  return withParams(opening, { systemPrompt });
}

// Grok keeps the rules a Session started with and ignores them on session/resume, so only session/new carries them.
function withRules(
  opening: AcpSessionOpening,
  rules: string,
): AcpSessionOpening {
  if (opening.method !== newMethod) return opening;

  return withParams(opening, { _meta: { ...opening.params._meta, rules } });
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
    _meta?: NewSessionRequest['_meta'];
  },
): AcpSessionOpening {
  if (opening.method === newMethod)
    return { method: newMethod, params: { ...opening.params, ...params } };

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
