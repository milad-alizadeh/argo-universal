// Throwaway. Run inside the isolated Argo Session, with its own CLI credentials.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const name = 'ios-prototype';

const sessionId = process.argv[2];

const began = performance.now();

function log(...args) {
  console.log(Math.round(performance.now() - began), 'ms', ...args);
}

function run(id, params) {
  const out = execFileSync(
    join(homedir(), '.argo', 'cli', 'bin', 'argo'),
    ['run', id, '--params', JSON.stringify(params), '--wait'],
    { encoding: 'utf8' },
  );

  return JSON.parse(out);
}

if (!sessionId) throw new Error('Pass this Argo Session ID');

const session = { sessionId };

log(
  execFileSync('/usr/bin/git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim(),
);

const config = run('run.status', session).configurations.find(
  (row) => row.name === name,
);

if (!config?.command.includes('-u EXPO_PUBLIC_ARGO_SERVER_URL'))
  throw new Error('Missing isolated Run');

const metro =
  config.status === 'ready'
    ? config
    : run('run.start', { ...session, name, timeoutMs: 90000 });

if (!metro.port) throw new Error('Metro unavailable. Check run.logs');

log(config.status === 'ready' ? 'Metro reused' : 'Metro started', metro.port);

const manifest = await (
  await fetch('http://127.0.0.1:' + metro.port + '/', {
    headers: { 'expo-platform': 'ios', accept: 'application/expo+json' },
    redirect: 'error',
  })
).json();

const url = new URL(manifest.launchAsset.url);

if (
  manifest.extra.expoClient.ios.bundleIdentifier !== 'app.argo.dev' ||
  !['127.0.0.1', 'localhost'].includes(url.hostname) ||
  url.port !== String(metro.port) ||
  url.pathname !== '/apps/universal-app/index.bundle' ||
  url.searchParams.get('platform') !== 'ios'
)
  throw new Error('Unexpected native manifest');

log(url.href);

const response = await fetch(url, { redirect: 'error' });

if (!response.ok) throw new Error((await response.text()).slice(0, 600));

const bytes = new Uint8Array(await response.arrayBuffer());

log(
  'Launch asset',
  bytes.length,
  'bytes',
  createHash('sha256').update(bytes).digest('hex'),
);

if (process.argv.includes('--bundle-only')) process.exit(0);

const status = () => run('simulator.status', session);

const target = status().appRuns?.find((row) => row.name === name);

if (!target) throw new Error('No matching Simulator target');

const { udid } = run('simulator.lease', session);

if (!udid) throw new Error('No lease');

log('Leased', udid);

run('simulator.play', { ...session, udid, candidateId: target.candidateId });

let last;

for (;;) {
  const state = status();

  if (state.selected !== udid || state.appRun !== name)
    throw new Error('Viewer or Run changed');
  const phase = state.phase;

  if (!phase || phase.kind === 'failed') throw new Error(JSON.stringify(phase));

  const step =
    phase.steps?.find((s) => s.state === 'current')?.step ?? phase.kind;

  if (last !== step) log(step);
  last = step;

  if (step === 'live') break;

  if (performance.now() - began > 2100000)
    throw new Error('Check Simulator status');
  await delay(2000);
}

log(
  'Check first frame in the viewer. Live alone does not verify screen content.',
);
