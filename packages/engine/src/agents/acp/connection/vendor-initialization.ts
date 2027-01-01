import type {
  AuthMethodTerminal,
  InitializeResponse,
} from '@agentclientprotocol/sdk/unstable';
import type { AgentLaunch } from '../../agent-launch';
import { vendorRegistryIds } from '../../vendor';

/*
 * Grok accepts ACP image blocks but omits image:true in initialize.
 * https://github.com/phuryn/grok-build-vscode/blob/main/research/vision-input.md
 */
const grokBuild = 'grok-build';

export function vendorInitialization(
  launch: Pick<AgentLaunch, 'registryId'>,
  initialization: InitializeResponse,
): InitializeResponse {
  if (launch.registryId === vendorRegistryIds.codex)
    return withDeviceCodeSignIn(initialization);

  if (launch.registryId !== grokBuild) return initialization;

  return withImagePrompts(initialization);
}

export const codexDeviceCode = 'chat-gpt-device-code';

/*
 * codex-acp's own ChatGPT method opens a browser on the Server Device and waits for it on `localhost`, so a
 * person on a Paired Device cannot finish it. Codex's device code sign-in prints a page and a one-time code
 * instead, which any Device can open; `codex-acp cli` runs the Codex CLI it ships (ADR-0083).
 */
const deviceCodeSignIn: AuthMethodTerminal & { type: 'terminal' } = {
  type: 'terminal',
  id: codexDeviceCode,
  name: 'ChatGPT with a code',
  description: 'Sign in on any device with a one-time code',
  args: ['cli', 'login', '--device-auth'],
};

/*
 * The method a Paired Device's choice runs as: codex-acp's own ChatGPT method would open a browser on the
 * Server Device, so a Paired Device that picks it gets the device code sign-in instead (ADR-0083).
 */
export function pairedDeviceMethod(
  launch: Pick<AgentLaunch, 'registryId'>,
  methodId: string,
): string {
  return launch.registryId === vendorRegistryIds.codex &&
    methodId === codexChatGpt
    ? codexDeviceCode
    : methodId;
}

const codexChatGpt = 'chat-gpt';

function withDeviceCodeSignIn(
  initialization: InitializeResponse,
): InitializeResponse {
  const methods = initialization.authMethods ?? [];

  if (methods.some(({ id }) => id === codexDeviceCode)) return initialization;

  return { ...initialization, authMethods: [...methods, deviceCodeSignIn] };
}

function withImagePrompts(
  initialization: InitializeResponse,
): InitializeResponse {
  return {
    ...initialization,
    agentCapabilities: {
      ...initialization.agentCapabilities,
      promptCapabilities: {
        ...initialization.agentCapabilities?.promptCapabilities,
        image: true,
      },
    },
  };
}

/*
 * Grok advertises no ACP systemPrompt and cuts MCP server instructions off after about 2,000 characters,
 * but appends `_meta.rules` on session/new to its system prompt. A resumed or loaded Session keeps that prompt
 * and ignores any new rules. Grok Build user guide, "Agent mode", "Session _meta options".
 */
export function takesSessionRules(
  launch: Pick<AgentLaunch, 'registryId'>,
): boolean {
  return launch.registryId === grokBuild;
}

/*
 * Cursor advertises no ACP systemPrompt, reads no `_meta` rules on session/new, and never shows its model the
 * instructions of the MCP servers a Client passes, so the Argo instructions go in the first prompt (#3173).
 */
const { cursor } = vendorRegistryIds;

export function takesPromptInstructions(
  launch: Pick<AgentLaunch, 'registryId'>,
): boolean {
  return launch.registryId === cursor;
}

/*
 * pi takes neither an ACP system prompt nor the Session's MCP servers (ADR-0053): `pi-launcher.ts` starts it with an
 * extension that registers Argo's own server and nothing else, so a managed server cannot reach it yet (ADR-0065
 * defers pi). The Server's managed servers are reported against that Agent rather than passed to it.
 */
export function takesMcpServers(
  launch: Pick<AgentLaunch, 'registryId'>,
): boolean {
  return launch.registryId !== vendorRegistryIds.pi;
}

/*
 * Cursor ignores the `subagents` client capability for its Task tool and reports each subagent only as a
 * `task` tool call, which Argo reads as a Subagent (`cursor-task-subagents.ts`).
 */
export function reportsSubagentsAsTaskCalls(
  launch: Pick<AgentLaunch, 'registryId'>,
): boolean {
  return launch.registryId === cursor;
}

/*
 * Grok Build reports each subagent as a `spawn_subagent` tool call plus `_x.ai/session/update`, and streams
 * none of the child's work. Argo reads that pair as a Subagent (`grok-spawn-subagents.ts`).
 */
export function reportsSubagentsAsSpawnCalls(
  launch: Pick<AgentLaunch, 'registryId'>,
): boolean {
  return launch.registryId === grokBuild;
}
