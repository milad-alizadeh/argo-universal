import { fork, type Serializable } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createScriptedAgent } from '@repo/mocks/agent/scripted-agent';
import { scriptedInitialization } from '@repo/mocks/agent/scripted-scenario';

const termMarker = process.argv[2];

const entry = fileURLToPath(
  new URL('./acp-process-worker.ts', import.meta.url),
);

const worker = fork(entry, termMarker ? [termMarker] : [], {
  execArgv: [],
  stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
});

const messages: Serializable[] = [];

const ready = (): Promise<void> =>
  new Promise<void>((resolve) => {
    worker.once('message', () => resolve());
  });

const exited = (): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    worker.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Worker exited with status ${code}`));
    });
  });

worker.on('message', (message: Serializable): void => {
  messages.push(message);
});

if (termMarker) process.on('SIGTERM', () => {});

await (termMarker ? ready() : exited());

const observation = { workerPid: worker.pid, messages };

const observationPath = process.env.ARGO_ACP_FIXTURE_OBSERVATION;

if (observationPath)
  writeFileSync(observationPath, JSON.stringify(observation));

createScriptedAgent({
  initialize: {
    ...scriptedInitialization,
    _meta: observation,
  },
  steps: [],
}).connect(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin));
