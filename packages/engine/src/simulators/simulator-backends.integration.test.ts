import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SimulatorStatus } from '@repo/contracts';
import { expect, it, onTestFinished, vi } from 'vitest';
import { FakePeach } from '#mocks/fake-peach';
import {
  createFakeSimulators,
  expoApp,
  type FakeSimulators,
  iphone,
} from '#mocks/fake-simulators';
import { SimulatorBackends } from './simulator-backends';

const checkout = { projectId: 'project', checkoutPath: '/checkout' };

const other = { projectId: 'project', checkoutPath: '/other' };

interface Setup {
  home: string;
  apple: FakeSimulators;
  peach: FakePeach;
  simulators: SimulatorBackends;
  // Another Server over the same home and devices, as after a restart.
  restart: () => SimulatorBackends;
}

async function setup(
  app?: Parameters<typeof createFakeSimulators>[1],
): Promise<Setup> {
  const home = await mkdtemp(join(tmpdir(), 'argo-backends-'));
  onTestFinished(() =>
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  );

  const apple = createFakeSimulators([iphone], app);
  const peach = new FakePeach();

  const restart = (): SimulatorBackends =>
    new SimulatorBackends({ home, apple: apple.input, peach: peach.cli });

  return { home, apple, peach, simulators: restart(), restart };
}

const untilStatus = async (
  statuses: AsyncIterator<SimulatorStatus>,
  matches: (status: SimulatorStatus) => boolean,
): Promise<SimulatorStatus> => {
  for (;;) {
    const next = await statuses.next();

    if (next.done) throw new Error('The status stream ended');

    if (matches(next.value)) return next.value;
  }
};

it('keeps every Checkout on Apple’s Simulator until the person chooses Peach', async () => {
  const { apple, peach, simulators } = await setup();

  await simulators.select(checkout, { udid: iphone.udid });

  await expect(simulators.status(checkout)).resolves.toMatchObject({
    backend: 'apple',
    backends: ['apple', 'peach'],
    selected: iphone.udid,
  });
  expect(apple.calls).toContain(`connect ${iphone.udid}`);
  expect(peach.calls).toEqual([]);
});

it('offers no choice where Peach is not installed, and refuses it', async () => {
  const { peach, simulators } = await setup();
  peach.installed = false;

  expect(await simulators.status(checkout)).not.toHaveProperty('backends');
  await expect(simulators.useBackend(checkout, 'peach')).rejects.toThrow(
    'Peach is not installed',
  );
});

it('leases a Peach device, never an Apple one, once Peach is chosen', async () => {
  const { apple, peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  const lease = await simulators.leases.lease(checkout);

  expect(lease).toEqual({
    udid: expect.stringMatching(/^peach-/u),
    peach: {
      sim: 'sim-1',
      howToUse: expect.stringContaining('peach describe --sim sim-1'),
    },
  });
  await expect(simulators.leases.lease(checkout)).resolves.toEqual(lease);
  expect(peach.calls.filter((call) => call.startsWith('open'))).toHaveLength(1);
  expect(apple.calls).toEqual([]);
});

it('gives each Checkout a Peach device of its own and refuses another’s', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.useBackend(other, 'peach');
  const mine = await simulators.leases.lease(checkout);
  const theirs = await simulators.leases.lease(other);

  expect(mine.udid).not.toBe(theirs.udid);
  expect(peach.running).toEqual(new Set(['sim-1', 'sim-2']));
  await expect(
    simulators.select(checkout, { udid: theirs.udid }),
  ).rejects.toThrow('Another Checkout leases that device');

  await simulators.leases.release(checkout);
  expect(peach.running).toEqual(new Set(['sim-2']));
});

it('gives the open device back when the backend changes, so one Checkout never runs two', async () => {
  const { apple, peach, simulators } = await setup();

  await simulators.select(checkout, { udid: iphone.udid });
  await simulators.useBackend(checkout, 'peach');
  expect(apple.links[0]?.isClosed()).toBe(true);

  await simulators.select(checkout, {});
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    backend: 'peach',
    phase: { kind: 'live' },
  });

  await simulators.useBackend(checkout, 'apple');
  expect(peach.running.size).toBe(0);
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    backend: 'apple',
    selected: null,
    phase: null,
  });
});

it('closes a Peach device that finishes starting after the person moved back to Apple', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  const release = peach.hold('open');
  const opening = simulators.select(checkout, {}).catch(() => void 0);
  await expect.poll(() => peach.calls).toContain('open sim-1');

  const leaving = simulators.useBackend(checkout, 'apple');
  release();
  await Promise.all([opening, leaving]);

  await expect.poll(() => peach.running.size).toBe(0);
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    backend: 'apple',
    selected: null,
  });
});

it('sends the Agent’s and the person’s input to Peach under the one input holder', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});
  peach.calls.length = 0;

  await expect(
    simulators.tap(checkout, { x: 0.5, y: 0.25 }, 'agent'),
  ).resolves.toEqual({ accepted: true, control: 'agent' });
  await simulators.type(checkout, 'hi\n', 'agent');
  await simulators.act(checkout, 'agent', (link) => link.home());
  expect(peach.calls).toEqual([
    'down 1 0.5,0.25',
    'up 1 0.5,0.25',
    'type 1 hi\n',
    'home sim-1',
  ]);

  await simulators.act(checkout, 'person', (link) =>
    link.touch('down', { x: 0.1, y: 0.1 }),
  );
  await expect(
    simulators.tap(checkout, { x: 0.5, y: 0.5 }, 'agent'),
  ).resolves.toEqual({ accepted: false, control: 'person' });
});

it('keeps input with the person across a change of backend', async () => {
  const { simulators } = await setup();

  simulators.takeControl(checkout);
  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});

  await expect(
    simulators.tap(checkout, { x: 0.5, y: 0.5 }, 'agent'),
  ).resolves.toEqual({ accepted: false, control: 'person' });
});

const base64 = (byte: number): string => Buffer.from([byte]).toString('base64');

it('streams the device’s video to its viewer', async () => {
  const { peach, simulators } = await setup();
  const abort = new AbortController();
  onTestFinished(() => abort.abort());

  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});
  const frames = simulators.frames(checkout, abort.signal);

  await expect(frames.next()).resolves.toEqual({
    done: false,
    value: { width: 786, height: 1704, keyframe: true, data: base64(1) },
  });
  const next = frames.next();
  peach.show(2);
  await expect(next).resolves.toMatchObject({ value: { data: base64(2) } });
});

it('starts a new device when the one it had crashed', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.leases.lease(checkout);
  peach.crash();

  await expect(simulators.leases.lease(checkout)).resolves.toMatchObject({
    peach: { sim: 'sim-2' },
  });
});

it('lets go of a device that crashed while it was watched, so the person can start another', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});
  peach.crash();

  await expect
    .poll(() => simulators.status(checkout))
    .toMatchObject({ selected: null, phase: null });
  await simulators.select(checkout, {});
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    phase: { kind: 'live' },
  });
});

it('moves a watcher to the chosen backend without a new subscription', async () => {
  const { simulators } = await setup();
  const abort = new AbortController();
  onTestFinished(() => abort.abort());
  const statuses = simulators.watch(checkout, abort.signal);

  await untilStatus(statuses, ({ backend }) => backend === 'apple');
  await simulators.useBackend(checkout, 'peach');
  await untilStatus(statuses, ({ backend }) => backend === 'peach');
  await simulators.select(checkout, {});

  await expect(
    untilStatus(statuses, ({ phase }) => phase?.kind === 'live'),
  ).resolves.toMatchObject({ backend: 'peach' });
});

it('opens the app from the Checkout’s Metro on Peach with no native build', async () => {
  const { apple, peach, simulators } = await setup(expoApp(true));

  await simulators.useBackend(checkout, 'peach');
  await expect(simulators.play(checkout, {})).resolves.toBeUndefined();

  expect(peach.calls).toContain('app sim-1 9101');
  expect(
    apple.calls.filter((call) => /^(boot|build|connect)/u.test(call)),
  ).toEqual([]);
});

it('says why a Peach device could not start and starts one on the next try', async () => {
  const { peach, simulators } = await setup();
  peach.failOpen('Sign in with peach login.');

  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    phase: {
      kind: 'failed',
      step: 'boot',
      reason: 'Sign in with peach login.',
    },
  });

  await simulators.select(checkout, {});
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    phase: { kind: 'live' },
  });
});

it('remembers the choice across a restart', async () => {
  const { home, simulators, restart } = await setup();

  await simulators.useBackend(checkout, 'peach');

  const restarted = restart();

  await expect(restarted.status(checkout)).resolves.toMatchObject({
    backend: 'peach',
    selected: null,
  });
  await expect(restarted.status(other)).resolves.toMatchObject({
    backend: 'apple',
  });
  expect(
    await readFile(join(home, 'simulator-backends', 'choices.json'), 'utf8'),
  ).toContain('peach');
});

it('closes its Peach devices with the Server', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.leases.lease(checkout);
  await simulators.close();

  expect(peach.running.size).toBe(0);
});

it('leases a device when the one an Agent names is not on the chosen backend', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.useBackend(other, 'peach');
  await simulators.select(other, {});
  const theirs = (await simulators.status(other)).selected ?? '';
  await simulators.shutdown(other, theirs);

  await simulators.select(checkout, { udid: iphone.udid });

  const { selected } = await simulators.status(checkout);
  expect(selected).toMatch(/^peach-/u);
  expect(selected).not.toBe(theirs);
  expect(peach.running.size).toBe(1);
});

it('boots nothing on the backend the Checkout left while its app was looked up', async () => {
  const { apple, simulators } = await setup();
  const { promise, resolve } = Promise.withResolvers<void>();
  const { find } = apple.input.apps;

  let asked = false;

  apple.input.apps.find = async (wanted): ReturnType<typeof find> => {
    asked = true;
    await promise;

    return find(wanted);
  };

  const opening = simulators.select(checkout, {});
  const refused = opening.catch(String);
  await expect.poll(() => asked).toBe(true);
  const leaving = simulators.useBackend(checkout, 'peach');
  resolve();
  await leaving;
  await expect(refused).resolves.toContain('changed its Simulator');

  expect(
    apple.calls.filter((call) => /^(boot|connect|launch)/u.test(call)),
  ).toEqual([]);
});

it('waits for the old device to go back before it opens one on the other backend', async () => {
  const { apple, peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});
  const release = peach.hold('close');
  const leaving = simulators.useBackend(checkout, 'apple');
  const opening = simulators.select(checkout, { udid: iphone.udid });

  await expect.poll(() => peach.calls).toContain('close sim-1');
  expect(apple.calls).not.toContain(`connect ${iphone.udid}`);

  release();
  await Promise.all([leaving, opening]);
  expect(apple.calls).toContain(`connect ${iphone.udid}`);
});

const pressed = (calls: string[]): string[] =>
  calls.filter((call) => /^(down|up|move)/u.test(call));

it('lifts the Agent’s finger and stops its swipe when the person presses', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});

  const swiping = simulators.swipe(
    checkout,
    { from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, durationMs: 2000 },
    'agent',
  );

  const stopped = swiping.catch(String);
  await expect.poll(() => pressed(peach.calls).length).toBeGreaterThan(2);

  await simulators.act(checkout, 'person', (link) =>
    link.touch('down', { x: 0.9, y: 0.1 }),
  );
  await expect(stopped).resolves.toContain('person took');
  await simulators.act(checkout, 'person', (link) =>
    link.touch('up', { x: 0.9, y: 0.1 }),
  );

  const calls = pressed(peach.calls);
  expect(calls.at(-3)).toMatch(/^up 1 /u);
  expect(calls.slice(-2)).toEqual(['down 1 0.9,0.1', 'up 1 0.9,0.1']);
});

it('stops the Agent’s typing when the person takes control', async () => {
  const { peach, simulators } = await setup();

  await simulators.useBackend(checkout, 'peach');
  await simulators.select(checkout, {});
  const typing = simulators.type(checkout, 'long text', 'agent');
  const stopped = typing.catch(String);

  simulators.takeControl(checkout);
  await expect(stopped).resolves.toContain('person took');
  expect(peach.calls).not.toContain('type 1 long text');
});

it('never lends more Peach devices than the cap to Checkouts that ask together', async () => {
  const { simulators } = await setup();

  const checkouts = Array.from({ length: 5 }, (_, index) => ({
    projectId: 'project',
    checkoutPath: `/checkout-${index}`,
  }));

  await Promise.all(
    checkouts.map((one) => simulators.useBackend(one, 'peach')),
  );
  vi.useFakeTimers({ toFake: ['Date'] });
  onTestFinished(() => void vi.useRealTimers());
  await Promise.all(
    checkouts.slice(0, 3).map((one) => simulators.leases.lease(one)),
  );
  await expect
    .poll(async () => (await simulators.status(checkouts[2] ?? checkout)).phase)
    .toEqual({ kind: 'live' });
  // Long enough that the first three count as left alone.
  vi.setSystemTime(Date.now() + 3_600_000);

  await Promise.all(
    checkouts.slice(3).map((one) => simulators.leases.lease(one)),
  );

  const statuses = await Promise.all(
    checkouts.map((one) => simulators.status(one)),
  );

  expect(statuses[0]?.devices).toHaveLength(3);
});

it('joins a Play of the app that is already opening instead of starting it twice', async () => {
  const { peach, simulators } = await setup(expoApp(true));

  await simulators.useBackend(checkout, 'peach');
  const release = peach.hold('app');
  const first = simulators.play(checkout, {});
  await expect.poll(() => peach.calls).toContain('app sim-1 9101');
  const second = simulators.play(checkout, {});
  await new Promise((resolve) => setTimeout(resolve, 50));
  release();
  await Promise.all([first, second]);

  expect(peach.calls.filter((call) => call.startsWith('app'))).toHaveLength(1);
});
