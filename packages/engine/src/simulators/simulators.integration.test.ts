import type { SimulatorStatus } from '@repo/contracts';
import { expect, it, onTestFinished } from 'vitest';
import {
  createFakeSimulators,
  type FakeSimulators,
  ipad,
  iphone,
  secondIphone,
} from '#mocks/fake-simulators';
import { Simulators } from './simulators';

const fixtureBundle = 'dev.argo.fixture';

const checkout = { projectId: 'project', checkoutPath: '/checkout' };

type Setup = {
  fake: FakeSimulators;
  simulators: Simulators;
  abort: AbortController;
};

const setup = (app?: Parameters<typeof createFakeSimulators>[1]): Setup => {
  const fake = createFakeSimulators([iphone, secondIphone, ipad], app);
  const simulators = new Simulators(fake.input);

  const abort = new AbortController();
  onTestFinished(() => abort.abort());

  return { fake, simulators, abort };
};

// The next status the watcher reports that satisfies the check.
async function until(
  statuses: AsyncIterator<SimulatorStatus>,
  matches: (status: SimulatorStatus) => boolean,
): Promise<SimulatorStatus> {
  for (;;) {
    const next = await statuses.next();

    if (next.done) throw new Error('The status stream ended');

    if (matches(next.value)) return next.value;
  }
}

const watched = (
  simulators: Simulators,
  abort: AbortController,
): AsyncIterator<SimulatorStatus> =>
  simulators.watch(checkout, abort.signal)[Symbol.asyncIterator]();

it('is unavailable when the Checkout has no app and no device', async () => {
  const { simulators } = setup();
  const empty = setup(undefined);
  empty.fake.app.current = undefined;

  await expect(empty.simulators.status(checkout)).resolves.toMatchObject({
    available: false,
    phase: null,
  });
  await expect(simulators.status(checkout)).resolves.toMatchObject({
    available: true,
    selected: null,
  });
});

it('opens a device with no app, for the Agent to build and install on, and stays available while it shows', async () => {
  const { fake, simulators, abort } = setup();
  fake.app.current = undefined;
  const statuses = watched(simulators, abort);

  await simulators.select(checkout, { udid: secondIphone.udid });
  const live = await until(statuses, ({ phase }) => phase?.kind === 'live');

  expect(live).toMatchObject({
    available: true,
    selected: secondIphone.udid,
    build: null,
  });
  expect(fake.calls).toEqual([
    `boot ${secondIphone.udid}`,
    `connect ${secondIphone.udid}`,
  ]);
  await expect(simulators.play(checkout, {})).rejects.toThrow(
    'No app in this Checkout can open in a Simulator.',
  );
});

it('lists iPhone and iPad devices, booted first', async () => {
  const { simulators } = setup();
  const { devices } = await simulators.status(checkout);

  expect(devices.map(({ udid }) => udid)).toEqual([
    iphone.udid,
    secondIphone.udid,
    ipad.udid,
  ]);
  expect(devices.map(({ booted }) => booted)).toEqual([true, false, false]);
});

it('opens an installed build without Metro: boots the device, links its companion and launches the app', async () => {
  const { fake, simulators, abort } = setup();
  const statuses = watched(simulators, abort);

  await simulators.select(checkout, { udid: secondIphone.udid });
  const live = await until(statuses, ({ phase }) => phase?.kind === 'live');

  expect(live).toMatchObject({
    selected: secondIphone.udid,
    build: 'installed',
  });
  expect(fake.calls).toEqual([
    `boot ${secondIphone.udid}`,
    `connect ${secondIphone.udid}`,
    `launch ${secondIphone.udid} ${fixtureBundle}`,
  ]);
});

it('names the startup steps as it goes, skipping the native build for an installed build', async () => {
  const { fake, simulators, abort } = setup();
  const statuses = watched(simulators, abort);
  const release = fake.holdLaunch();

  const opening = simulators.select(checkout, { udid: secondIphone.udid });

  const starting = await until(
    statuses,
    ({ phase }) =>
      phase?.kind === 'starting' &&
      phase.steps.some(
        ({ step, state }) => step === 'javascript' && state === 'current',
      ),
  );

  expect(
    starting.phase?.kind === 'starting' &&
      starting.phase.steps.map(({ step, state }) => [step, state]),
  ).toEqual([
    ['boot', 'done'],
    ['javascript', 'current'],
  ]);

  release();
  await opening;
});

it('switching devices leaves the previous one running and ends only its link', async () => {
  const { fake, simulators } = setup();

  await simulators.select(checkout, { udid: iphone.udid });
  await simulators.select(checkout, { udid: ipad.udid });

  expect(fake.calls.some((call) => call.startsWith('shutdown'))).toBe(false);
  expect(fake.links.map((link) => link.isClosed())).toEqual([true, false]);

  const { devices, selected } = await simulators.status(checkout);

  expect(selected).toBe(ipad.udid);
  expect(devices.find(({ udid }) => udid === iphone.udid)?.booted).toBe(true);
});

it('keeps a second Checkout from opening the same device', async () => {
  const { fake, simulators } = setup();
  const other = { ...checkout, checkoutPath: '/other' };

  await simulators.select(checkout, { udid: iphone.udid });
  await simulators.select(other, { udid: iphone.udid });

  expect((await simulators.status(other)).phase).toMatchObject({
    kind: 'failed',
    reason: expect.stringContaining('Another Checkout'),
  });
  expect(fake.links).toHaveLength(1);
  expect(fake.links[0]?.isClosed()).toBe(false);
});

it('cannot shut down a Simulator opened by another Checkout', async () => {
  const { fake, simulators } = setup();

  await simulators.select(checkout, { udid: iphone.udid });
  await expect(
    simulators.shutdown({ ...checkout, checkoutPath: '/other' }, iphone.udid),
  ).rejects.toThrow('This Checkout has not opened that Simulator.');

  expect(fake.calls).not.toContain(`shutdown ${iphone.udid}`);
  expect(fake.links[0]?.isClosed()).toBe(false);
});

it('shuts the selected device down on its own, leaving the Checkout and its choice', async () => {
  const { fake, simulators } = setup();

  await simulators.select(checkout, { udid: iphone.udid });
  await simulators.shutdown(checkout, iphone.udid);

  expect(fake.calls).toContain(`shutdown ${iphone.udid}`);
  expect(fake.links[0]?.isClosed()).toBe(true);

  const status = await simulators.status(checkout);

  expect(status.selected).toBe(iphone.udid);
  expect(status.devices.find(({ udid }) => udid === iphone.udid)?.booted).toBe(
    false,
  );
  expect(status.phase).toBeNull();
});

it('sends taps and swipes to the device as fractions of its screen', async () => {
  const { fake, simulators } = setup();
  await simulators.select(checkout, { udid: iphone.udid });

  await simulators.tap(checkout, { x: 0.25, y: 0.5 }, 'agent');
  await simulators.swipe(
    checkout,
    { from: { x: 0.5, y: 0.8 }, to: { x: 0.5, y: 0.2 }, durationMs: 300 },
    'agent',
  );

  expect(fake.links[0]?.taps).toEqual([{ x: 0.25, y: 0.5 }]);
  expect(fake.links[0]?.swipes).toEqual([
    { from: { x: 0.5, y: 0.8 }, to: { x: 0.5, y: 0.2 }, durationMs: 300 },
  ]);
});

it('gives a person input at once, refuses the Agent until they hand back, then takes the Agent again', async () => {
  const { fake, simulators } = setup();
  await simulators.select(checkout, { udid: iphone.udid });

  await expect(
    simulators.tap(checkout, { x: 0.1, y: 0.1 }, 'agent'),
  ).resolves.toEqual({ accepted: true, control: 'agent' });

  await expect(
    simulators.tap(checkout, { x: 0.2, y: 0.2 }, 'person'),
  ).resolves.toEqual({ accepted: true, control: 'person' });

  await expect(
    simulators.tap(checkout, { x: 0.3, y: 0.3 }, 'agent'),
  ).resolves.toEqual({ accepted: false, control: 'person' });

  // Nothing but the explicit handback returns input; a quiet while does not.
  await expect(
    simulators.swipe(
      checkout,
      { from: { x: 0, y: 0 }, to: { x: 1, y: 1 } },
      'agent',
    ),
  ).resolves.toMatchObject({ accepted: false });

  simulators.handBack(checkout);

  await expect(
    simulators.tap(checkout, { x: 0.4, y: 0.4 }, 'agent'),
  ).resolves.toEqual({ accepted: true, control: 'agent' });

  expect(fake.links[0]?.taps).toEqual([
    { x: 0.1, y: 0.1 },
    { x: 0.2, y: 0.2 },
    { x: 0.4, y: 0.4 },
  ]);
});

it('lets a person take control without touching the screen', async () => {
  const { simulators } = setup();
  await simulators.select(checkout, { udid: iphone.udid });

  simulators.takeControl(checkout);

  expect((await simulators.status(checkout)).control).toBe('person');
});

it('streams a keyframe first to each viewer that joins', async () => {
  const { simulators } = setup();
  await simulators.select(checkout, { udid: iphone.udid });

  const viewers = [new AbortController(), new AbortController()];

  for (const viewer of viewers) {
    const frames = simulators
      .frames(checkout, viewer.signal)
      [Symbol.asyncIterator]();

    const first = await frames.next();

    expect(first.value).toMatchObject({ keyframe: true, width: 1206 });
    expect(first.value?.data).toBe('AAAAAWc=');
    viewer.abort();
  }
});

it('streams and accepts input while the app is still opening', async () => {
  const { fake, simulators, abort } = setup();
  const release = fake.holdLaunch();
  const opening = simulators.select(checkout, { udid: iphone.udid });

  try {
    await until(
      watched(simulators, abort),
      ({ phase }) =>
        phase?.kind === 'starting' &&
        phase.steps.some(
          ({ step, state }) => step === 'javascript' && state === 'current',
        ),
    );

    const frames = simulators.frames(checkout, abort.signal);
    expect((await frames.next()).value).toMatchObject({ keyframe: true });
    await frames.return(void 0);
    await expect(
      simulators.tap(checkout, { x: 0.5, y: 0.5 }, 'agent'),
    ).resolves.toMatchObject({ accepted: true });
  } finally {
    release();
    await opening;
  }
});

it('keeps the device and Run alive when the link drops, and reconnects to the same device', async () => {
  const { fake, simulators, abort } = setup();
  const statuses = watched(simulators, abort);

  await simulators.select(checkout, { udid: iphone.udid });
  await until(statuses, ({ phase }) => phase?.kind === 'live');

  fake.failNext('connect', 'Companion not ready');
  fake.links[0]?.drop();

  const reconnecting = await until(
    statuses,
    ({ phase }) => phase?.kind === 'reconnecting',
  );

  expect(reconnecting.selected).toBe(iphone.udid);
  await until(statuses, ({ phase }) => phase?.kind === 'live');

  expect(fake.calls.some((call) => call.startsWith('shutdown'))).toBe(false);
  expect(fake.links.map(({ udid }) => udid)).toEqual([
    iphone.udid,
    iphone.udid,
  ]);
  expect(fake.links[1]?.isClosed()).toBe(false);
});

it('keeps the app launch failure when the device reconnects', async () => {
  const { fake, simulators, abort } = setup();
  const release = fake.holdLaunch();
  const statuses = watched(simulators, abort);
  const opening = simulators.select(checkout, { udid: iphone.udid });

  try {
    await until(statuses, ({ streaming }) => streaming === true);
    fake.links[0]?.drop();
    await until(statuses, ({ phase }) => phase?.kind === 'reconnecting');
    fake.failNext('launch', 'App launch failed');
  } finally {
    release();
    await opening;
  }

  await expect(
    until(statuses, ({ streaming }) => streaming === true),
  ).resolves.toMatchObject({
    phase: { kind: 'failed', reason: 'App launch failed' },
  });
});

it('leads a development build with no ready Metro to its Run instead of starting', async () => {
  const { fake, simulators } = setup({
    bundleId: fixtureBundle,
    build: 'metro',
    metro: { runName: 'expo', ready: false },
  });

  await simulators.select(checkout, { udid: iphone.udid });

  await expect(simulators.status(checkout)).resolves.toMatchObject({
    build: 'metro',
    phase: { kind: 'metro-stopped', runName: 'expo' },
  });
  expect(fake.calls).toEqual([]);
});

it('opens a development build once its Metro is ready', async () => {
  const { fake, simulators } = setup({
    bundleId: fixtureBundle,
    build: 'metro',
    metro: { runName: 'expo', ready: true },
  });

  await simulators.select(checkout, { udid: iphone.udid });

  await expect(simulators.status(checkout)).resolves.toMatchObject({
    build: 'metro',
    phase: { kind: 'live' },
  });
  expect(fake.calls).toContain(`launch ${iphone.udid} ${fixtureBundle}`);
});

it('names the failed step and the Run to blame, and opens again on retry', async () => {
  const { fake, simulators } = setup({
    bundleId: fixtureBundle,
    build: 'metro',
    metro: { runName: 'expo', ready: true },
  });

  fake.failNext('launch', 'The app is not installed');
  await simulators.select(checkout, { udid: iphone.udid });

  await expect(simulators.status(checkout)).resolves.toMatchObject({
    phase: {
      kind: 'failed',
      step: 'javascript',
      reason: 'The app is not installed',
      runName: 'expo',
    },
  });

  await simulators.select(checkout, { udid: iphone.udid });

  await expect(simulators.status(checkout)).resolves.toMatchObject({
    phase: { kind: 'live' },
  });
});

it('fails at the boot step when the device will not boot', async () => {
  const { fake, simulators } = setup();

  fake.failNext('boot', 'Unable to boot device');
  await simulators.select(checkout, { udid: secondIphone.udid });

  await expect(simulators.status(checkout)).resolves.toMatchObject({
    phase: { kind: 'failed', step: 'boot', runName: null },
  });
});

it('refuses to shut down anything simctl did not list', async () => {
  const { fake, simulators } = setup();

  for (const udid of ['all', '--help', 'not-a-device'])
    await expect(simulators.shutdown(checkout, udid)).rejects.toThrow(
      /not an iOS Simulator/u,
    );

  expect(fake.calls).toEqual([]);
});

it('types text on the device, and refuses the Agent’s typing while a person holds input', async () => {
  const { fake, simulators } = setup();
  await simulators.select(checkout, { udid: iphone.udid });

  await expect(simulators.type(checkout, 'hi', 'agent')).resolves.toEqual({
    accepted: true,
    control: 'agent',
  });

  await simulators.type(checkout, 'yo', 'person');

  await expect(simulators.type(checkout, 'no', 'agent')).resolves.toEqual({
    accepted: false,
    control: 'person',
  });

  expect(fake.links[0]?.typed).toEqual(['hi', 'yo']);
});

it('presses Home on the device for a person, which takes input', async () => {
  const { fake, simulators } = setup();
  await simulators.select(checkout, { udid: iphone.udid });

  await expect(
    simulators.act(checkout, 'person', (link) => link.home()),
  ).resolves.toEqual({ accepted: true, control: 'person' });

  expect(fake.links[0]?.homePresses).toBe(1);
});

it('refuses the Agent’s Home while a person holds input', async () => {
  const { fake, simulators } = setup();
  await simulators.select(checkout, { udid: iphone.udid });
  simulators.takeControl(checkout);

  await expect(
    simulators.act(checkout, 'agent', (link) => link.home()),
  ).resolves.toEqual({ accepted: false, control: 'person' });

  expect(fake.links[0]?.homePresses).toBe(0);
});
