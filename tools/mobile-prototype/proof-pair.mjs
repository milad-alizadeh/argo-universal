import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { isolatedRun } from './local-device.mjs';
import { record, surfaceRecording } from './record.mjs';

const { connectOwner, watchForDevice } = createRequire(import.meta.url)(
  './.local/owner.cjs',
);

const { port, home } = isolatedRun();

const claim = 'Test-' + randomUUID().slice(0, 12);

const toggle = 'switch.follow-up-suggestions';

const composer = 'button.composer';

const samples = [];

const retained = process.argv.includes('--retained');

const freshTrial = process.argv.includes('--new-phone');

if (freshTrial && retained) throw new Error('Choose one device mode');

const phone = freshTrial ? 'focus-' + randomUUID() : 'local-phone';

function outputDirectory() {
  if (freshTrial) return fs.mkdtempSync('.local/matched/focus-');

  return retained ? fs.mkdtempSync('.local/matched/disclosure-') : '.local';
}

const out = outputDirectory();

const surface =
  process.env.PROBE_SURFACE === '1' ? surfaceRecording(out) : null;

console.log(out);

const now = () => performance.now();

let stage = 'start';

const timer = setTimeout(() => {
  console.error('deadline', stage);
  process.exit(1);
}, 45000);

async function fail(r, request) {
  const failure = stage;

  if (!failure.startsWith('logs')) {
    const l = await request('logs');
    console.error(l.errors.map((x) => x.split(':')[0].slice(0, 48)));
  }

  throw new Error(failure + ' ' + r.error);
}

function rss(root) {
  let pid = root;
  const values = [];

  for (let i = 0; i < 3; i++) {
    values.push(
      Number(execFileSync('/bin/ps', ['-p', String(pid), '-o', 'rss='])),
    );

    if (i < 2)
      pid = Number(execFileSync('/usr/bin/pgrep', ['-P', String(pid)]));
  }

  samples.push({ stage: 'RSS KiB agent, host, JS', values });
}

const driver = () => {
  const start = now();

  const child = spawn('/bin/bash', ['run.sh', '--paired', '--agent'], {
    env: {
      ...process.env,
      PROBE_CLAIM: claim,
      PROBE_PHONE: freshTrial ? phone : undefined,
    },
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  const closed = new Promise((resolve) => child.once('exit', resolve));

  const input = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();

  async function call(op, target, arg) {
    const text = op === 'type' ? arg : undefined;
    const until = text ? undefined : arg;
    stage = op + ' ' + (target || until?.id || '');
    const begin = op === 'launch' ? start : now();
    child.stdin.write(
      JSON.stringify({ op, target, until, text, timeout_ms: 6500 }) + '\n',
    );
    const line = (await input.next()).value;

    return parse(line, begin, call);
  }

  function parse(line, begin, request) {
    const wall_ms = now() - begin;
    const r = JSON.parse(line);
    samples.push({
      stage,
      wall_ms,
      bytes: Buffer.byteLength(line) + 1,
      agent_us: r.us,
      paint_us: r.paint_us,
      frame: r.frame,
    });

    if (!stage.startsWith('tap switch'))
      console.log(stage, wall_ms.toFixed(2), r.frame, r.error || '');

    if (r.error) return fail(r, request);

    return r;
  }

  return {
    call,
    sample: () => rss(child.pid),
    close: () => {
      child.stdin.end();

      return closed;
    },
  };
};

async function pair(call) {
  const address = '127.0.0.1:' + port;
  /* Local Server Device only. The phone uses Noise. */
  // oxlint-disable-next-line sonarjs/no-clear-text-protocols
  const owner = connectOwner('ws://' + address);
  let asking;

  try {
    asking = await watchForDevice(owner);
    await exchange({ owner, asking, address, call });
  } finally {
    asking?.stop();
    owner.close();
  }
}

async function capture(call, name) {
  const { tree } = await call('inspect');

  if (tree.screen[1] !== (name === 'settings' ? 'Settings' : 'Composer'))
    throw new Error('unexpected screen');

  const file = surface
    ? await surface.capture(call)
    : (await call('screenshot')).file;

  fs.copyFileSync(file, out + '/paired-' + name + '.png');
  fs.writeFileSync(
    out + '/paired-' + name + '.json',
    JSON.stringify(tree, null, 2),
  );
}

const loaded = (value) => ({
  all: [
    { id: toggle, enabled: true, value: String(value) },
    { id: 'picker.auto-compact' },
  ],
});

async function prove(call, logs) {
  await capture(call, 'settings');

  const action = async () => {
    await call('tap', composer, loaded(!retained));
    await capture(call, 'before');
    await call('tap', toggle, { id: toggle, value: String(retained) });

    try {
      await capture(call, 'after');
    } finally {
      if (retained) await call('tap', toggle, { id: toggle, value: 'false' });
    }
  };

  await filmAction(logs, action);

  const evidence = (await call('logs')).logs.filter((l) =>
    /^source (encrypted system.info|RN field|.*code-field.tsx|Expo Button|router.navigate|.*field-link.ios.tsx|ToggleView.onIsOnChange|Fabric event|persisted follow-up-suggestions|apps\/universal-app|ReactFabric|packages\/client\/src\/screens\/settings)/.test(
      l,
    ),
  );

  fs.writeFileSync(
    out + '/paired-trace.json',
    JSON.stringify(evidence, null, 2),
  );
  console.log(evidence.slice(-3));

  for (const expected of [
    ...(freshTrial
      ? [
          'code-field.tsx',
          'Fabric event topFocus',
          'Fabric event topBlur',
          'Fabric event topChange',
        ]
      : []),
    'Expo Button.onButtonPress',
    'Fabric event topButtonPress',
    'router.navigate /settings/composer',
    'ToggleView.onIsOnChange 0',
    'Fabric event topIsOnChange',
    'persisted follow-up-suggestions',
  ]) {
    if (!evidence.some((l) => l.includes(expected)))
      throw new Error('missing ' + expected);
  }
}

async function warm(call) {
  await call('tap', composer, loaded(false));
  const begin = now();

  for (let i = 0; i < 50; i++) {
    const value = String(i % 2 === 0);
    const r = await call('tap', toggle, { id: toggle, value });

    if (r.set?.[toggle]?.[2] !== value) throw new Error('missing diff');
  }

  samples.push({ stage: '50 warm actions', wall_ms: now() - begin });

  if (
    fs.readFileSync(
      home + '/' + phone + '/follow-up-suggestions.json',
      'utf8',
    ) !== 'false'
  )
    throw new Error('missing write');
}

async function run(fresh, film) {
  const begin = now();
  const { call, close, sample } = driver();

  try {
    await call('launch', undefined, {
      id: fresh ? 'button.enter-code-instead' : composer,
      enabled: true,
    });

    if (fresh) await pair(call);
    samples.push({
      stage: fresh
        ? 'launch through pairing to settings'
        : 'reconnect to settings',
      wall_ms: now() - begin,
    });
    const logs = await checkConnection(call);
    await (film ? prove(call, logs) : warm(call));
    sample();
  } finally {
    await close();
  }
}

try {
  await run(!retained, true);
  await run(false, false);
  console.log('verified');
} finally {
  clearTimeout(timer);
  fs.writeFileSync(
    out + '/paired-times.json',
    JSON.stringify(samples, null, 2),
  );
}

async function submit(call, address, ticket) {
  await call('tap', 'button.enter-code-instead', { id: 'code' });
  await call('focus', 'address', { id: 'focus', value: 'address' });
  await call('type', 'address', address);
  await call('focus', 'code', { id: 'focus', value: 'code' });
  await call('type', 'code', ticket);
  await call('tap', 'button.connect', {
    id: 'message',
    value: 'Waiting for approval',
  });
}

async function approve(owner, asking) {
  stage = 'allow';
  const reg = await asking.first;

  if (reg.claimedName !== claim || reg.claimedPlatform !== 'ios')
    throw new Error('unrecognized Device ' + JSON.stringify(reg) + ' wanted ' + claim);
  const t = now();
  await owner.client.pairing.allow.mutate({ deviceId: reg.deviceId });
  samples.push({ stage, wall_ms: now() - t });
}

async function exchange({ owner, asking, address, call }) {
  stage = 'mint';
  const { invite } = await owner.client.pairing.mint.mutate();

  await submit(call, address, invite.ticket);
  await approve(owner, asking);
  await call('wait', undefined, { id: composer, enabled: true });
}

async function checkConnection(call) {
  const logs = (await call('logs')).logs;

  if (!logs.some((l) => l.startsWith('source encrypted system.info')))
    throw new Error('missing RPC');

  return logs;
}

async function filmAction(logs, action) {
  if (surface) {
    await action();
    const before = fs.readFileSync(out + '/paired-before.png');
    const after = fs.readFileSync(out + '/paired-after.png');

    if (before.equals(after)) throw new Error('Toggle did not change pixels');
    surface.finish();
  } else await record(logs, action, out);
}
