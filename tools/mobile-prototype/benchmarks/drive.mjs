import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { isolatedRun } from '../local-device.mjs';
import { record } from '../record.mjs';

const { connectOwner, watchForDevice } = createRequire(import.meta.url)(
  '../.local/owner.cjs',
);

const claim = 'Test-' + randomUUID().slice(0, 12);

fs.mkdirSync('.local/matched', { recursive: true });

const dir = fs.mkdtempSync(process.cwd() + '/.local/matched/run-');

const address = '127.0.0.1:' + isolatedRun().port;

let app, input, asking, owner;

const start = performance.now();

const commands = createInterface({ input: process.stdin, terminal: false });

async function ask(op, target, arg) {
  const text = op === 'type' ? arg : undefined;
  const until = op === 'type' ? undefined : arg;
  const begin = performance.now();

  if (op === 'launch') {
    app = spawn('/bin/bash', ['run.sh', '--paired', '--agent'], {
      env: { ...process.env, PROBE_CLAIM: claim },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    input = createInterface({ input: app.stdout })[Symbol.asyncIterator]();
  }

  app.stdin.write(
    JSON.stringify({ op, target, until, text, timeout_ms: 6000 }) + '\n',
  );
  const line = (await input.next()).value;
  const end = performance.now();

  return save({ line, op, target, begin, end });
}

function save({ line, op, target, begin, end }) {
  const r = JSON.parse(line);
  const tree = r.tree || r.set || {};
  delete tree.code;

  if (r.file) fs.copyFileSync(r.file, dir + '/' + r.frame + '.png');

  const result = {
    op,
    target,
    begin: begin - start,
    end: end - start,
    ms: end - begin,
    bytes: Buffer.byteLength(line) + 1,
    frame: r.frame,
    us: r.us,
    paint: r.paint_us,
    error: r.error,
    tree,
    events: r.logs?.filter((x) =>
      /^source (input RCTUITextField RCTBackedTextFieldDelegateAdapter|RN field |Fabric event|ToggleView|persisted follow-up|encrypted system)/.test(
        x,
      ),
    ),
  };

  fs.appendFileSync(dir + '/trace.jsonl', JSON.stringify(result) + '\n');
  display(result, r, tree);

  return r;
}

function display(result, r, tree) {
  console.log(
    result.ms.toFixed(2),
    r.frame,
    r.error || '',
    result.events ||
      Object.keys(tree)
        .map((k) => k + ' ' + (tree[k][2] || tree[k][1]))
        .join(', '),
  );
}

function sample() {
  let pid = app.pid;
  const values = [];

  for (let i = 0; i < 3; i++) {
    values.push(
      Number(execFileSync('/bin/ps', ['-o', 'rss=', '-p', String(pid)])),
    );

    if (i < 2)
      pid = Number(execFileSync('/usr/bin/pgrep', ['-P', String(pid)]));
  }

  fs.writeFileSync(dir + '/rss.json', JSON.stringify(values));
  console.log(values);
}

async function recordoff() {
  if (owner) throw new Error('ticket active');
  const state = await ask('inspect');
  const toggle = 'switch.follow-up-suggestions';

  if (state.tree?.[toggle]?.[2] !== 'true') throw new Error('not on');
  const before = await ask('screenshot');

  if (!before.file) throw new Error('capture unavailable');
  await capture((await ask('logs')).logs, async () => {
    await ask('tap', toggle, { id: toggle, value: 'false' });
    await ask('screenshot');
  });
}

async function approve() {
  const reg = await asking.first;

  if (reg.claimedName !== claim || reg.claimedPlatform !== 'ios')
    throw new Error('unknown');
  await owner.client.pairing.allow.mutate({ deviceId: reg.deviceId });
  asking.stop();
  owner.close();
  owner = null;
  await ask('wait', null, { id: 'button.composer', enabled: true });
}

async function ticket() {
  // oxlint-disable-next-line sonarjs/no-clear-text-protocols -- loopback test owner
  owner = connectOwner('ws://' + address);
  asking = await watchForDevice(owner);
  const { invite } = await owner.client.pairing.mint.mutate();
  await ask('type', 'code', invite.ticket);
}

console.log(dir);

try {
  for await (const line of commands) {
    const [op, target, id, value] = line.split(' ');

    if (op === 'exit') break;

    if (op === 'rss') {
      sample();
      continue;
    }

    if (op === 'record-off') {
      await recordoff();
      continue;
    }

    if (op === 'restart') {
      app.stdin.end();
      await new Promise((resolve) => app.once('exit', resolve));
      await ask('launch', null, { id: 'button.composer', enabled: true });
      continue;
    }

    if (op === 'address') {
      await ask('type', 'address', address);
      continue;
    }

    if (op === 'ticket') {
      await ticket();
      continue;
    }

    if (op === 'approve') {
      await approve();
      continue;
    }

    if (op === 'screenshot' && owner) throw new Error('ticket active');
    await ask(
      op,
      target,
      id ? { id, value: value?.replaceAll('_', ' ') } : undefined,
    );
  }
} finally {
  if (owner) {
    asking?.stop();
    owner.close();
  }

  app?.stdin.end();
}

async function capture(logs, action) {
  const previous = process.cwd();
  fs.mkdirSync(dir + '/.local', { recursive: true });
  process.chdir(dir);

  try {
    await record(logs, action);
  } finally {
    process.chdir(previous);
  }
}
