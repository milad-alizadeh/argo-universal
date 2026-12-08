import type { SessionUpdate } from '@agentclientprotocol/sdk/unstable';
import type { ScriptedScenario } from './scripted-scenario.ts';

export const feedScenario = (
  updates: readonly SessionUpdate[],
): ScriptedScenario => ({
  steps: updates.map((update) => ({ type: 'update', update })),
});
