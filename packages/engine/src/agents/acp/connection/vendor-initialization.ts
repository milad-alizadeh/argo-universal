import type { InitializeResponse } from '@agentclientprotocol/sdk/unstable';
import type { AgentLaunch } from '../../agent-launch';

/*
 * Grok accepts ACP image blocks but omits image:true in initialize.
 * https://github.com/phuryn/grok-build-vscode/blob/main/research/vision-input.md
 */
const grokBuild = 'grok-build';

export function vendorInitialization(
  launch: Pick<AgentLaunch, 'registryId'>,
  initialization: InitializeResponse,
): InitializeResponse {
  if (launch.registryId !== grokBuild) return initialization;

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
 * but appends `_meta.rules` on session/new to its system prompt. A resumed or loaded Session keeps that prompt
 * and ignores any new rules. Grok Build user guide, "Agent mode", "Session _meta options".
 */
export function takesSessionRules(
  launch: Pick<AgentLaunch, 'registryId'>,
): boolean {
  return launch.registryId === grokBuild;
}
