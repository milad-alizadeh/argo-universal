import { fork } from 'node:child_process';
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
const messages: unknown[] = [];
const ready = () =>
  new Promise<void>((resolve) => {
    worker.once('message', () => resolve());
  });
const exited = () =>
  new Promise<void>((resolve, reject) => {
    worker.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Worker exited with status ${code}`));
    });
  });

worker.on('message', (message: unknown) => messages.push(message));
if (termMarker) process.on('SIGTERM', () => {});

await (termMarker ? ready() : exited());

createScriptedAgent({
  initialize: {
    ...scriptedInitialization,
    _meta: { workerPid: worker.pid, messages },
  },
  steps: [],
}).connect(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin));
