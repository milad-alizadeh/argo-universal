import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentMetadata } from '@repo/mocks/agent';
import type { ScriptedScenario } from '@repo/mocks/agent/scripted-scenario';
import { initTestRepository } from '@repo/mocks/git/test-repository';
import { onTestFinished } from 'vitest';
import type { AcpResourceInput } from '../src/agents';
import type { EngineInput } from '../src/engine/machine';
import { openTestDatabase } from './database';
import { type EngineTestOptions, startEngineTestHost } from './engine';
import { createScriptedAgentProcess } from './scripted-agent';
import { keepNothingAwake } from './scripted-engine';

export const emptySessionInput = {
  projectId: 'project-1',
  agent: 'mock',
  checkout: { type: 'main' as const },
  configOptions: [],
  prompt: [],
};

type AcpScenario = ScriptedScenario & { autoExit?: boolean } & Partial<
    Pick<
      EngineInput,
      | 'pluginNetwork'
      | 'watchPlugins'
      | 'fetchAgents'
      | 'caffeinate'
      | 'operationWaitClock'
      | 'slashCommandsWaitMs'
      | 'argoToolsGraceMs'
      | 'conversationProvider'
      | 'notificationOptions'
      | 'voiceIdleMs'
      | 'voiceReconnectGraceMs'
      | 'archiveUndoMs'
      | 'terminalSpawner'
      | 'simulatorPorts'
      | 'mcpNetwork'
      | 'secretStore'
    >
  > &
  Pick<
    AcpResourceInput,
    'closeTimeoutMs' | 'launchLoginTerminal' | 'launchProcess' | 'sessionAccess'
  > & {
    // Writes first-party fixture Plugins into the Engine's home before it starts.
    installPlugins?: (home: string) => Promise<void>;
    // Starts over the storage a stopped Engine left (its `home`), as an app restart does.
    restartOver?: string;
    // Installed beside the main Agent, each with its own scripted process.
    otherAgents?: readonly string[];
  };

type AcpHost = Awaited<ReturnType<typeof startEngineTestHost>> & {
  agent: ReturnType<typeof createScriptedAgentProcess>;
};

export const startAcpEngine = (
  scenario: AcpScenario = { steps: [] },
  createId: () => string = randomUUID,
  agentId?: string,
): Promise<AcpHost> => launchAcpFixture(scenario, { createId, agentId });

const launchAcpFixture = async (
  scenario: AcpScenario,
  identity: { createId: () => string; agentId?: string },
): Promise<AcpHost> => {
  const { directory, ...opened } = await setupAcpStorage(scenario);
  const agent = createScriptedAgentProcess(scenario);
  const options = engineOptions(scenario, { ...opened, agent, ...identity });

  const host = await startEngineTestHost(options);

  onTestFinished(() =>
    stopAcpFixture({ host, agent, storage: opened.storage, directory }),
  );

  return { ...host, agent };
};

type TestStorage = ReturnType<typeof openTestDatabase>;

type OpenedStorage = {
  // None when the Engine starts over a stopped Engine's storage.
  storage: TestStorage | undefined;
  home: string;
};

type AcpStorage = OpenedStorage & { directory: string };

async function openFixtureStorage(
  scenario: AcpScenario,
  directory: string,
): Promise<OpenedStorage> {
  if (scenario.restartOver)
    return { storage: undefined, home: scenario.restartOver };
  await initTestRepository(directory);
  const storage = openTestDatabase({}, directory);

  return { storage, home: storage.directory };
}

const setupAcpStorage = async (scenario: AcpScenario): Promise<AcpStorage> => {
  const directory = realpathSync(
    mkdtempSync(join(tmpdir(), 'argo-acp-engine-')),
  );

  const opened = await openFixtureStorage(scenario, directory);
  await scenario.installPlugins?.(opened.home);

  return { ...opened, directory };
};

type Fixture = OpenedStorage & {
  agent: ReturnType<typeof createScriptedAgentProcess>;
  createId: () => string;
  agentId?: string;
};

// No Conversation provider unless a test supplies one, whatever the shell's ARGO_CONVERSATION_PROVIDER says.
const conversationProviderOf = (
  scenario: AcpScenario,
): AcpScenario['conversationProvider'] => scenario.conversationProvider ?? null;

// Turns keep the Mac awake through nothing unless a test supplies its own caffeinate.
const caffeinateOf = (scenario: AcpScenario): AcpScenario['caffeinate'] =>
  scenario.caffeinate ?? keepNothingAwake;

// Most tests have Agents that send no Slash command list; they must not wait for one.
const scenarioOptions = (scenario: AcpScenario): EngineTestOptions => ({
  pluginNetwork: scenario.pluginNetwork,
  watchPlugins: scenario.watchPlugins,
  caffeinate: caffeinateOf(scenario),
  operationWaitClock: scenario.operationWaitClock,
  slashCommandsWaitMs: scenario.slashCommandsWaitMs ?? 0,
  argoToolsGraceMs: scenario.argoToolsGraceMs ?? Number.POSITIVE_INFINITY,
  conversationProvider: conversationProviderOf(scenario),
  notificationOptions: scenario.notificationOptions,
  voiceIdleMs: scenario.voiceIdleMs,
  voiceReconnectGraceMs: scenario.voiceReconnectGraceMs,
  archiveUndoMs: scenario.archiveUndoMs,
  terminalSpawner: scenario.terminalSpawner,
  simulatorPorts: scenario.simulatorPorts,
  mcpNetwork: scenario.mcpNetwork,
});

const fixtureAgents = (
  scenario: AcpScenario,
  agentId = 'mock',
): EngineTestOptions['fixtureAgents'] =>
  [agentId, ...(scenario.otherAgents ?? [])].map(createAgentMetadata);

const engineOptions = (
  scenario: AcpScenario,
  fixture: Fixture,
): EngineTestOptions => {
  const options: EngineTestOptions = {
    ...scenarioOptions(scenario),
    database: fixture.storage?.database,
    home: fixture.home,
    createId: fixture.createId,
    fixtureAgents: fixtureAgents(scenario, fixture.agentId),
    acp: acpOptions(scenario, fixture.agent),
  };

  if (scenario.fetchAgents) options.fetchAgents = scenario.fetchAgents;

  // Only a test that reads or seeds Secrets supplies a store; the others keep the fixture's own.
  if (scenario.secretStore) options.secretStore = scenario.secretStore;

  return options;
};

const acpOptions = (
  scenario: AcpScenario,
  agent: Fixture['agent'],
): NonNullable<EngineTestOptions['acp']> => ({
  ...agent,
  launchProcess: scenario.launchProcess ?? agent.launchProcess,
  launchLoginTerminal: scenario.launchLoginTerminal,
  closeTimeoutMs: scenario.closeTimeoutMs,
  sessionAccess: scenario.sessionAccess,
});

type FixtureCleanup = Pick<Fixture, 'agent' | 'storage'> & {
  host: Awaited<ReturnType<typeof startEngineTestHost>>;
  directory: string;
};

const stopAcpFixture = async ({
  host,
  agent,
  storage,
  directory,
}: FixtureCleanup): Promise<void> => {
  for (const process of agent.processes) process.exited.resolve();
  await host.stop();
  storage?.remove();
  rmSync(directory, { recursive: true, force: true });
};
