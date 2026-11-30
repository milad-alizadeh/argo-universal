import { readFile } from 'node:fs/promises';
import { launchAcpProcess } from '@repo/engine/agent-runtime';
import { pollUntil } from '@repo/process';

const home = process.env.ARGO_HOME;

const pidFile = process.env.ARGO_FIXTURE_PIDFILE;

if (!home || !pidFile) throw new Error('Missing Agent fixture paths');

process.on('SIGTERM', () => {});

await launchAcpProcess(
  {
    projectId: '',
    agentId: 'agent-mock',
    version: '',
    authContext: 'subscription',
    executable: process.execPath,
    args: [
      '-e',
      `
    const { spawn } = require('node:child_process');
    const { writeFileSync } = require('node:fs');
    const descendant = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    const [pidFile, engine] = process.argv.slice(1);
    writeFileSync(pidFile, JSON.stringify({
      engine: Number(engine), command: descendant.pid, wrapper: process.ppid, launcher: process.pid,
    }));
    setInterval(() => {}, 1000);
  `,
      pidFile,
      String(process.pid),
    ],
    cwd: home,
    env: {},
  },
  home,
);

await pollUntil(
  () =>
    readFile(pidFile, 'utf8').then(
      (text) => text || undefined,
      () => {},
    ),
  'Agent did not start',
);

process.send?.({ type: 'ready', port: 7337 });
