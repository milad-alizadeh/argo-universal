import { fstatSync } from 'node:fs';
/*
 * Disposable phone test only. The driver consumes the one-use code over a private
 * pipe, verifies submission on the private app home and acknowledges the waiting UI.
 */
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { isolatedRun } from '../local-device.mjs';

const { connectOwner, watchForDevice } = createRequire(import.meta.url)(
  '../.local/owner.cjs',
);

function requireDriver() {
  if (
    ![0, 1].every((fd) => fstatSync(fd).isFIFO() || fstatSync(fd).isSocket()) ||
    process.stdin.isTTY ||
    !Number.isInteger(isolatedRun().port)
  )
    throw new Error('Expected guarded test driver with private pipes');
}

async function confirmSubmission(lines, asking) {
  let early = false;
  void asking.first.then(
    () => {
      early = true;
    },
    () => {
      early = true;
    },
  );
  const ready = await lines.next();

  if (ready.value !== 'submit' || early)
    throw new Error('Unexpected previous request');
  process.stdout.write('armed\n');
  const decision = await lines.next();

  if (decision.done || decision.value !== 'verified-waiting')
    throw new Error('Submission unverified');
}

async function exchange(owner, asking, home) {
  const lines = createInterface({ input: process.stdin })[
    Symbol.asyncIterator
  ]();

  const { invite } = await owner.client.pairing.mint.mutate();
  process.stdout.write(
    JSON.stringify({
      ticket: invite.ticket,
      address: '127.0.0.1:' + isolatedRun().port,
    }) + '\n',
  );
  await confirmSubmission(lines, asking);
  const reg = await asking.first;
  const android = process.argv[2] === '--android';
  const name = android ? process.env.PROBE_CLAIM : 'iPhone';
  if (android && !/^Android-[0-9a-f]{24}$/.test(name ?? ''))
    throw new Error('Missing isolated Android test identity');

  if (
    isolatedRun().home !== home ||
    reg.claimedName !== name ||
    reg.claimedPlatform !== (android ? 'android' : 'ios')
  )
    throw new Error('Unexpected registration');
  await owner.client.pairing.allow.mutate({ deviceId: reg.deviceId });
  process.stdout.write('allowed\n');
}

async function listen(owner, home) {
  const asking = await watchForDevice(owner);

  try {
    await exchange(owner, asking, home);
  } finally {
    asking.stop();
  }
}

async function run() {
  requireDriver();
  const { port, home } = isolatedRun();
  const address = '127.0.0.1:' + port;
  // oxlint-disable-next-line sonarjs/no-clear-text-protocols
  const owner = connectOwner('ws://' + address);
  const deadline = setTimeout(() => process.exit(1), 115000);

  try {
    await listen(owner, home);
  } finally {
    clearTimeout(deadline);
    owner.close();
  }
}

try {
  await run();
} catch {
  console.error('Isolated owner stopped without confirming pairing');
  process.exitCode = 1;
} finally {
  process.stdin.destroy();
}
