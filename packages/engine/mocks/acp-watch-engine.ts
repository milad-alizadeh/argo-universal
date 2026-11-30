import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initTestRepository } from '@repo/mocks/git/test-repository';
import { createInstallationPorts } from '@repo/mocks/registry/installation';
import { waitFor } from 'xstate';
import { composeEngine } from '../src/engine/compose';
import { fixtureRegistry } from './agent-fixtures';
import { readEngineTestHost } from './engine-read';
import { MemorySecretStore } from './memory-secret-store';

const home = process.argv[2];

if (!home) throw new Error('Missing test Engine home');

const identity = { agent: 'watch-fixture', label: 'Watch fixture', logo: '' };

const observation = join(home, 'observation.json');

const registry = fixtureRegistry([identity], {
  WATCH_REPORT_DEPENDENCIES: '1',
  ARGO_ACP_FIXTURE_OBSERVATION: observation,
});

const agentEntry = new URL('./acp-process-agent.ts', import.meta.url);

const executable = `#!${process.execPath}\nawait import(${JSON.stringify(agentEntry.href)});\n`;

const projectPath = join(home, 'project');

await initTestRepository(projectPath);

const engine = composeEngine({
  home,
  cliEntry: fileURLToPath(
    new URL('../../../apps/cli/bin/argo.mjs', import.meta.url),
  ),
  discoveryName: `Watch test ${randomUUID()}`,
  firstPartyPluginsDirectory: join(home, 'shipped-plugins'),
  userHome: join(home, 'user'),
  port: 0,
  version: '1.0.0',
  startedAt: new Date().toISOString(),
  now: Date.now,
  createId: randomUUID,
  fetchAgents: async () => JSON.stringify(registry),
  installationPorts: createInstallationPorts({
    bytes: Buffer.from(executable),
  }),
  conversationProvider: null,
  secretStore: new MemorySecretStore(),
}).start();

try {
  await waitFor(engine, (snapshot) => snapshot.matches({ live: 'running' }));
  const { caller } = readEngineTestHost(engine);
  const { projectId } = await caller.project.add({ path: projectPath });
  await caller.agent.install({ id: identity.agent });
  await caller.session.new({
    projectId,
    agent: identity.agent,
    checkout: { type: 'main' },
    configOptions: [],
    prompt: [],
  });
  process.send?.({
    type: 'worker-exited',
    watch: process.env.WATCH_REPORT_DEPENDENCIES,
    observation: await readFile(observation, 'utf8'),
  });
} finally {
  engine.send({ type: 'engine.stop', reason: 'SIGTERM' });
  await waitFor(engine, (snapshot) => snapshot.status === 'done');
}
