import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitFor } from 'xstate';
import { composeEngine } from '../src/engine/compose';
import {
  createResourceOpening,
  deferLaunch,
  resourceLaunch,
} from './acp-resource';
import { MemorySecretStore } from './memory-secret-store';

const home = process.argv[2];
if (!home) throw new Error('Missing test Engine home');
const holdWorker = process.argv.includes('--hold-worker');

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
  fetchAgents: async () =>
    JSON.stringify({ version: '1.0.0', agents: [], extensions: [] }),
  conversationProvider: null,
  secretStore: new MemorySecretStore(),
}).start();

try {
  const { context } = await waitFor(engine, (snapshot) =>
    snapshot.matches({ live: 'running' }),
  );
  const lease = await context.acpResources.open({
    ...createResourceOpening(),
    launch: deferLaunch({
      ...resourceLaunch,
      cwd: home,
      executable: process.execPath,
      args: [
        fileURLToPath(new URL('./acp-process-agent.ts', import.meta.url)),
        ...(holdWorker ? [join(home, 'term')] : []),
      ],
      env: { WATCH_REPORT_DEPENDENCIES: '1' },
    }),
  });
  process.send?.({
    type: 'worker-observed',
    enginePid: process.pid,
    agentPid: Number(lease.sessionId.split(':')[0]),
    watch: process.env.WATCH_REPORT_DEPENDENCIES,
    ...lease.initialization._meta,
  });
  if (holdWorker) await new Promise(() => {});
  await lease.close();
} finally {
  engine.send({ type: 'engine.stop', reason: 'SIGTERM' });
  await waitFor(engine, (snapshot) => snapshot.status === 'done');
}
