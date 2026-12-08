import type { InitializeResponse } from '@agentclientprotocol/sdk/unstable';
import type { AgentLaunch } from '../../agent-launch';

/*
 * Grok accepts ACP image blocks but omits image:true in initialize.
 * https://github.com/phuryn/grok-build-vscode/blob/main/research/vision-input.md
 */
export function vendorInitialization(
  launch: Pick<AgentLaunch, 'registryId'>,
  initialization: InitializeResponse,
): InitializeResponse {
  if (launch.registryId !== 'grok-build') return initialization;

  return withImagePrompts(initialization);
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
 * but appends `_meta.rules` on session/new to its system prompt and keeps it across session/resume and session/load.
 * ~/.grok/docs/user-guide/15-agent-mode.md, "Session _meta options"
 */
export function takesSessionRules(
  launch: Pick<AgentLaunch, 'registryId'>,
): boolean {
  return launch.registryId === 'grok-build';
}
