import { createHash } from 'node:crypto';
import {
  writeFileSync,
  appendFileSync,
  mkdtempSync,
  readFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { environment, composite, closeCompositor, screen } from '../ios.mts';
import { Lines } from '../lines.mts';
import { centre, pick, type Control, type Pair } from '../protocol.mts';
import { exercise } from './edits.mts';
import { registration } from './owner.mts';
import { refocus } from './refocus.mts';
import { switchCase } from './switch.mts';

type Field = {
  keyboard: number;
  focused: boolean;
  length: number;
  matches: boolean;
  selection: number[];
  box: Control['box'];
  kind: string;
};
const root = resolve('.local/ios-input');
const app = resolve('.local/ios-app/App.app/Argo');
const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('Expected Metro Run port');
if (
  createHash('sha256').update(readFileSync(app)).digest('hex') !==
  '417aca618f9e807114ee15e29b441a0a01c3daaba1aa4a11924f321d72b5082c'
)
  throw Error('Unverified client');
const home = mkdtempSync(join(root, 'trial-'));
console.log(home);
const env = {
  ...environment(home),
  DYLD_INSERT_LIBRARIES: join(root, 'libInput.dylib'),
  PHONE_LINK:
    'exp+argo://expo-development-client/?url=' +
    encodeURIComponent('http://localhost:' + port),
};
const start = performance.now();
const host = new Lines(app, [], { env, cwd: home, log: join(home, 'app.log') });
const deadline = setTimeout(() => host.process.kill('SIGTERM'), 120000);
async function ask(order: Record<string, unknown>) {
  const reply = await host.ask(order);
  if (reply.error) throw Error(String(reply.error));
  return reply;
}
async function controls() {
  return (await ask({ controls: true })).controls as Control[];
}
async function fields(expected = '') {
  return (await ask({ editor: { expected } })).fields as Field[];
}
async function wait<T>(
  name: string,
  read: () => Promise<T | undefined>,
  ms = 5000,
): Promise<T> {
  const end = performance.now() + ms;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (performance.now() > end)
      throw Error(
        'Timeout waiting for ' +
          (sensitive && name.endsWith('_key') ? 'ticket key' : name),
      );
    await new Promise<void>((resolve) =>
      setTimeout(
        resolve,
        Math.min(40, Math.max(1, (ms - end + performance.now()) / 4)),
      ),
    );
  }
}
async function find(name: string, ms = 5000) {
  return wait(name, async () => pick(await controls(), name, screen), ms);
}
async function tap(at: Pair) {
  await ask({ from: at, to: at, seconds: 0.06 });
}
async function capture(stage: string) {
  const picture = join(home, stage + '.png');
  const reply = await ask({ layers: picture });
  await composite(picture, reply.layers as string[]);
}
function report(stage: string, begin: number, ack = performance.now()) {
  const row = { stage, ack: ack - begin, observed: performance.now() - begin };
  appendFileSync(join(home, 'times.jsonl'), JSON.stringify(row) + '\n');
  console.log(row);
}
async function still(stage: string) {
  const end = performance.now() + 15000;
  let last: Buffer | undefined;
  do {
    await capture(stage);
    const data = readFileSync(join(home, stage + '.png'));
    if (last?.equals(data)) return;
    last = data;
  } while (performance.now() < end);
  throw Error('Unsettled capture ' + stage);
}
async function settings() {
  const drawer = performance.now();
  await tap([39, 85]);
  const open = performance.now();
  const row = await wait('settings row', async () =>
    (await controls()).find(
      (c) =>
        c.type === 'RCTViewComponentView' &&
        c.label === 'Settings' &&
        c.box[0] >= 16,
    ),
  );
  report('drawer', drawer, open);
  await still('drawer');
  const start = performance.now();
  await tap(centre(row));
  const pressed = performance.now();
  await find('Composer');
  report('settings', start, pressed);
  await still('settings');
  const trace = (motion: string) => ask({ editor: { motion } });
  async function navigate(direction: 'push' | 'back', stage: string) {
    const point: Pair =
      direction === 'push' ? centre(await find('Composer')) : [38, 85];
    await trace(direction);
    const begin = performance.now();
    await tap(point);
    const ack = performance.now();
    await find(direction === 'push' ? 'Follow-up suggestions' : 'Composer');
    report(stage, begin, ack);
    await wait(
      direction + ' didAppear',
      async () => (await trace('state')).appeared || undefined,
    );
    const result = await trace('end');
    writeFileSync(join(home, stage + '.json'), JSON.stringify(result));
  }
  await navigate('push', 'push');
  await still('composer');
  const mode = process.env.PROBE_SWITCH;
  if (mode)
    await switchCase(home, mode, ask, tap, find, still, async () => {
      await navigate('back', 'leave');
      await navigate('push', 'reenter');
    });
  await navigate('back', 'back');
  await still('returned');
}
let owner: Awaited<ReturnType<typeof registration>> | undefined;
let sensitive = false;
async function key(id: string) {
  const at = centre(await find(id + '_key'));
  await tap(at);
}
async function digits(text: string) {
  await wait('rendered code', async () => {
    const current = (await controls())
      .filter(
        (c) => c.type === 'RCTAccessibilityElement' && /^\d$/.test(c.label),
      )
      .map((c) => c.label)
      .join('');
    return current === text || undefined;
  });
}
try {
  await host.ask();
  const ready = performance.now();
  await find('Enter code instead', 60000);
  report('launch', start, ready);
  const tree = await controls();
  if (tree.some((c) => c.label.startsWith('Runtime version: exposdk:'))) {
    await tap(centre(await find('Close')));
    await wait(
      'onboarding dismissal',
      async () =>
        !(await controls()).some((c) =>
          c.label.startsWith('Runtime version: exposdk:'),
        ) || undefined,
    );
  }
  await capture('startup');
  const begin = performance.now();
  await tap(centre(await find('Enter code instead')));
  const ack = performance.now();
  await find('Address');
  await find('2_key');
  report('manual', begin, ack);
  await capture('manual');
  const firstKey = performance.now();
  await key('2');
  const pressed = performance.now();
  await digits('2');
  report('digit', firstKey, pressed);
  await capture('digit');
  await key('Delete');
  await digits('');
  await capture('deleted');
  if (process.env.PROBE_APPEARANCE_RUN === '1') {
    owner = await registration();
    sensitive = true;
    let entered = '';
    for (const digit of owner.ticket) {
      await key(digit);
      entered += digit;
      await digits(entered);
    }
  }
  const address = (await fields()).find((f) => f.keyboard === 3);
  if (!address) throw Error('No address field');
  const focus = performance.now();
  const [x, y, width, height] = address.box;
  await tap([x + width / 2, y + height / 2]);
  const touched = performance.now();
  await wait('address focus', async () =>
    (await fields()).find((f) => f.keyboard === 3 && f.focused),
  );
  report('focus', focus, touched);
  const typed = performance.now();
  if (!(await ask({ type: '127.0.0.1' })).ok) throw Error('Address lost focus');
  const inserted = performance.now();
  await wait('typed address', async () =>
    (await fields('127.0.0.1')).find(
      (f) => f.keyboard === 3 && f.focused && f.matches,
    ),
  );
  report('type', typed, inserted);
  if (!sensitive) await capture('address');
  await exercise((order) => host.ask(order), home);
  if (!owner) {
    await capture('restored');
    await refocus(home, ask, tap, capture, digits, key);
  } else {
    const ip = '127.0.0.1';
    const address = ip + ':' + owner.port;
    const complete = await ask({
      editor: {
        action: 'insert',
        keyboard: 3,
        before: ip,
        caret: [9, 9],
        text: ':' + owner.port,
        expected: address,
      },
    });
    if (!(complete.editor as Field).matches)
      throw Error('Port was not retained');
    const connect = centre(await find('Connect'));
    owner.arm();
    const submitted = performance.now();
    await tap(connect);
    const sent = performance.now();
    await wait(
      'approval alert',
      async () =>
        (await ask({ editor: { presentation: true } })).waiting === true ||
        undefined,
      10000,
    );
    report('registration', submitted, sent);
    const approval = performance.now();
    await owner.approve();
    const allowed = performance.now();
    await find('No Projects yet', 15000);
    await wait(
      'alert dismissed',
      async () =>
        (await ask({ editor: { presentation: true } })).dialogs === 0 ||
        undefined,
    );
    report('approval', approval, allowed);
    sensitive = false;
    await still('sessions');
    await settings();
    console.log('PASS pairing');
    writeFileSync(
      join(home, 'complete.json'),
      JSON.stringify({ durationMs: performance.now() - start }),
    );
  }
} catch (error) {
  if (sensitive && host.process.exitCode === null) {
    const tree = await controls();
    console.log(
      'registered',
      owner?.registered(),
      'presentation',
      await ask({ editor: { presentation: true } }),
      'buttons',
      [
        'Connect',
        'Cancel',
        'Waiting for approval',
        'Search Sessions',
        'Open navigation',
      ].filter((name) => pick(tree, name, screen)),
    );
  }
  if (
    !sensitive &&
    host.process.exitCode === null &&
    host.process.signalCode === null
  ) {
    console.log('editor state', await fields());
    await capture('failure');
  }
  throw error;
} finally {
  owner?.close();
  clearTimeout(deadline);
  await host.close();
  await closeCompositor();
}
