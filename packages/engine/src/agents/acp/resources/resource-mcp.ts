import { join } from 'node:path';
import type {
  McpServer,
  NewSessionRequest,
  PromptRequest,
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
  AcpResourceInput,
  EntryKind,
  AcpOpenInput,
  PromptInstructions,
  AcpSessionOpening,
  SessionProcessAccess,
  AcpSessionLease,
} from './resource-types';

// One Session's opening: the connection it runs on, what it asks for, the connection's kind, and the managed servers.
export type ResourceSessionOpening = {
  connection: AcpConnection;
  input: AcpOpenInput;
  entry: EntryKind;
  managedMcp?: ManagedMcp;
};

export async function openResourceSession(
  opening: ResourceSessionOpening,
): Promise<AcpSessionLease> {
  const { connection, input, entry } = opening;
  const route = instructionsRoute(connection);

  const lease = await connection.open(
    withSessionMcp(opening, route, managed(opening)),
  );

  const argoTools =
    entry.kind === 'private' ? entry.access.argoTools : undefined;

  const promptInstructions =
    route === 'prompt' && entry.kind === 'private'
      ? firstPromptInstructions(input, entry)
      : undefined;

  return {
    ...lease,
    connectionKind: entry.kind,
    argoTools,
    promptInstructions,
  };
}

const newMethod = 'session/new';

// Where an Agent takes the Argo instructions beside its own system prompt, if anywhere.
type InstructionsRoute = 'systemPrompt' | 'rules' | 'prompt' | 'none';

function instructionsRoute(connection: AcpConnection): InstructionsRoute {
  if (connection.takesSystemPrompt()) return 'systemPrompt';

  if (connection.takesSessionRules()) return 'rules';

  if (connection.takesPromptInstructions()) return 'prompt';

  return 'none';
}

/*
 * Prompts after session/new get one more text block, after the person's own so a Slash command still leads, until the Agent accepts one.
 * A resumed Session keeps the block in its history, so it gets none. The Feed keeps the Prompt as written (ADR-0012).
 */
function firstPromptInstructions(
  input: AcpOpenInput,
  entry: PrivateEntry,
): PromptInstructions | undefined {
  if (input.opening.method !== newMethod) return undefined;

  const block = {
    type: 'text' as const,
    text: argoBlock(instructionsText(choicesOf(entry), input.devices)),
  };

  let pending = true;

  return {
    add: (prompt: PromptRequest): PromptRequest =>
      pending ? { ...prompt, prompt: [...prompt.prompt, block] } : prompt,
    accepted: () => {
      pending = false;
    },
  };
}

type PrivateEntry = Extract<EntryKind, { kind: 'private' }>;

const argoBlock = (text: string): string =>
  `<argo-instructions>\nArgo's instructions for this Session. They come from Argo, not from the person.\n\n${text}\n</argo-instructions>`;

const choicesOf = (entry: PrivateEntry): ArgoInstructionChoices => ({
  todoList: entry.access.environment.todoList !== false,
});

type ManagedMcp = NonNullable<AcpResourceInput['managedMcp']>;

/*
 * The Project's managed MCP servers, as one list the Agent sees by name (ADR-0065). Each reaches the Agent as a
 * brokered stdio entry, which every ACP Agent takes: `agentCapabilities.mcpCapabilities` declares only the http,
 * sse and acp transports, so an Agent that declares none still accepts these. An Agent whose adapter drops
 * `mcpServers` altogether gets none and is reported instead.
 */
function managed({
  connection,
  input,
  entry,
  managedMcp,
}: ResourceSessionOpening): McpServer[] {
  if (!managedMcp || entry.kind === 'shared' || input.sessionId === undefined)
    return [];

  return managedMcp({
    sessionId: input.sessionId,
    projectId: input.launch.projectId,
    agentId: input.launch.agentId,
    cwd: input.opening.params.cwd,
    environment: entry.access.environment,
    brokerToken: entry.access.brokerToken,
    takesMcpServers: connection.takesMcpServers(),
  });
}

// A Session with Agent access gets its Argo MCP server and, when the Agent takes them, the Argo instructions in its system prompt (ADR-0053).
function withSessionMcp(
  { input, entry }: ResourceSessionOpening,
  route: InstructionsRoute,
  managedServers: McpServer[],
): AcpOpenInput {
  if (entry.kind === 'shared') return input;

  const withManaged = appendServers(input.opening, managedServers);

  if (entry.access.argoAccess === false)
    return { ...input, opening: withManaged };

  const choices = choicesOf(entry);
  const server = sessionServer(entry.access, sessionId(input), choices);
  const opening = allowArgoTools(appendServer(withManaged, server), server);

  if (route === 'none' || route === 'prompt') return { ...input, opening };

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

const appendServer = (
  opening: AcpSessionOpening,
  server: McpServer,
): AcpSessionOpening => appendServers(opening, [server]);

function appendServers(
  opening: AcpSessionOpening,
  servers: McpServer[],
): AcpSessionOpening {
  if (servers.length === 0) return opening;

  const mcpServers: McpServer[] = [
    ...(opening.params.mcpServers ?? []),
    ...servers,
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
