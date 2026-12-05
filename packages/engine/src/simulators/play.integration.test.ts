import type { SimulatorStatus } from '@repo/contracts';
import { expect, it, onTestFinished, vi } from 'vitest';
import { bareTarget, expoTarget, metroPort } from '#mocks/fake-play';
import {
  createFakeSimulators,
  expoApp,
  type FakeSimulators,
  iphone,
  secondIphone,
} from '#mocks/fake-simulators';
import { Simulators } from './simulators';

const checkout = { projectId: 'project', checkoutPath: '/checkout' };

const otherCheckout = { projectId: 'project', checkoutPath: '/other' };

type Setup = {
  fake: FakeSimulators;
  simulators: Simulators;
  abort: AbortController;
};

const setup = (ready = true, targets = [expoTarget]): Setup => {
  const fake = createFakeSimulators(
    [iphone, secondIphone],
    expoApp(ready, targets),
  );

  const simulators = new Simulators(fake.input);

  const abort = new AbortController();

  onTestFinished(() => abort.abort());

  return { fake, simulators, abort };
};

const phaseOf = async (
  simulators: Simulators,
): Promise<SimulatorStatus['phase']> =>
  (await simulators.status(checkout)).phase;

const builds = (calls: string[]): string[] =>
  calls.filter((call) => call.startsWith('build '));

const metroUrl = encodeURIComponent(`http://localhost:${metroPort}`);

const url = `exp+fixture://expo-development-client/?url=${metroUrl}&disableOnboarding=1`;

const taken = 'Another Checkout';

const runStart = 'run.start expo';

const firstKey =
  'hash-1|ios|debug|xcode-1|arm64|dev.argo.fixture|expo|e3b0c44298fc';

const bareKey =
  'hash-1|ios|debug|xcode-1|arm64|dev.argo.bare|react-native|e3b0c44298fc';

it('builds the first time, keeps the build by its fingerprint, and opens the app on this Checkout’s Metro', async () => {
  const { fake, simulators } = setup();

  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
  expect(fake.calls).toEqual([
    `claim ${iphone.udid} /checkout`,
    `boot ${iphone.udid}`,
    `connect ${iphone.udid}`,
    `build ${iphone.udid} ${expoTarget.root}`,
    `keep ${firstKey}`,
    runStart,
    `connected ${metroPort} ${expoTarget.bundleId}`,
    `terminate ${iphone.udid} ${expoTarget.bundleId}`,
    `open ${iphone.udid} ${url}`,
    `connected ${metroPort} ${expoTarget.bundleId}`,
  ]);
});

it('keeps the live device and native build when playing again after a JavaScript-only edit', async () => {
  const { fake, simulators } = setup();

  await simulators.play(checkout, { udid: iphone.udid });
  await simulators.play(checkout, { udid: iphone.udid });

  expect(builds(fake.calls)).toHaveLength(1);
  expect(fake.links).toHaveLength(1);
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('builds again when a native input changed the fingerprint', async () => {
  const { fake, simulators } = setup();

  await simulators.play(checkout, { udid: iphone.udid });
  fake.play.fingerprint = 'hash-2';
  await simulators.play(checkout, { udid: iphone.udid });

  expect(builds(fake.calls)).toHaveLength(2);
  expect(fake.calls).toContain(
    'keep hash-2|ios|debug|xcode-1|arm64|dev.argo.fixture|expo|e3b0c44298fc',
  );
});

it('builds when compatibility cannot be verified', async () => {
  const { fake, simulators } = setup();
  fake.play.fingerprint = undefined;

  await simulators.play(checkout, { udid: iphone.udid });
  await simulators.play(checkout, { udid: iphone.udid });

  expect(builds(fake.calls)).toHaveLength(2);
  expect(fake.calls.some((call) => call.startsWith('keep'))).toBe(false);
});

it('installs the cached build on a device that has none instead of building', async () => {
  const { fake, simulators } = setup();

  await simulators.play(checkout, { udid: iphone.udid });
  await simulators.play(checkout, { udid: secondIphone.udid });

  expect(builds(fake.calls)).toHaveLength(1);
  expect(fake.calls).toContain(
    `install ${secondIphone.udid} /cache/${expoTarget.bundleId}.app`,
  );
});

it('rebuilds on request even when the cached build fits', async () => {
  const { fake, simulators } = setup();

  await simulators.play(checkout, { udid: iphone.udid });
  await simulators.rebuildNative(checkout);

  expect(builds(fake.calls)).toHaveLength(2);
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('names the steps it goes through, leaving the native build out when the build fits', async () => {
  const { fake, simulators, abort } = setup();
  await simulators.play(checkout, { udid: iphone.udid });

  const seen: string[][] = [];

  const watching = (async (): Promise<void> => {
    for await (const { phase } of simulators.watch(checkout, abort.signal))
      if (phase?.kind === 'starting')
        seen.push(phase.steps.map(({ step }) => step));
  })();

  await simulators.play(checkout, { udid: iphone.udid });
  abort.abort();
  await watching;

  expect(seen.length).toBeGreaterThan(0);
  expect(seen.at(-1)).toEqual(['boot', 'metro', 'javascript']);
  expect(fake.calls).toContain(runStart);
});

it('fails at the Metro step with the Run to read when Metro will not start', async () => {
  const { fake, simulators } = setup(false);
  fake.play.metroResult = {
    ready: false,
    name: 'expo',
    status: 'crashed',
    exitCode: 1,
    tail: 'Port 8081 is in use',
  };

  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    step: 'metro',
    runName: 'expo',
    reason: expect.stringContaining('Port 8081 is in use'),
  });
});

it('fails at the JavaScript step when the app never connects to this Metro', async () => {
  const { fake, simulators } = setup();
  fake.play.connects = false;

  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    step: 'javascript',
    runName: 'expo',
  });
});

it('fails at the build step with the reason, and builds again on retry', async () => {
  const { fake, simulators } = setup();
  fake.play.failBuild = 'xcodebuild failed';

  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    step: 'build',
    reason: 'xcodebuild failed',
    runName: null,
  });

  fake.play.failBuild = undefined;
  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('does not take a device whose app another Checkout is running', async () => {
  const { fake, simulators } = setup();

  await simulators.play(otherCheckout, { udid: iphone.udid });
  fake.calls.length = 0;
  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    reason: expect.stringContaining(taken),
  });
  expect(fake.calls).toEqual([]);

  await simulators.play(checkout, { udid: secondIphone.udid });

  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

const shopTarget = {
  ...expoTarget,
  id: 'run:shop',
  bundleId: 'dev.argo.shop',
  run: { ...expoTarget.run, name: 'shop' },
};

it('opens the Simulator without choosing between two stopped apps', async () => {
  const { fake, simulators } = setup(false, [expoTarget, shopTarget]);

  await simulators.select(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
  expect(fake.calls).toEqual([`boot ${iphone.udid}`, `connect ${iphone.udid}`]);
});

it('plays the Run named by the caller when two apps are configured', async () => {
  const { fake, simulators } = setup(false, [expoTarget, shopTarget]);

  await simulators.play(checkout, {
    udid: iphone.udid,
    candidateId: 'run:shop',
  });

  expect(fake.calls).toContain('run.start shop');
  expect(fake.calls).not.toContain(runStart);
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('starts the single configured Run when opening the Simulator', async () => {
  const { fake, simulators } = setup(false);

  await simulators.select(checkout, { udid: iphone.udid });

  expect(fake.calls).toContain(runStart);
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('opens on Metro already serving the Checkout without starting the configured Run', async () => {
  const { fake, simulators } = setup(false);
  fake.play.existingPort = metroPort;

  await simulators.select(checkout, { udid: iphone.udid });

  expect(fake.calls).not.toContain(runStart);
  expect(fake.calls).toContain(`open ${iphone.udid} ${url}`);
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('attaches to an existing Expo server even when the Checkout has no mobile Run', async () => {
  const target = { ...expoTarget, run: { ...expoTarget.run, saved: false } };
  const { fake, simulators } = setup(false, [target]);
  fake.play.existingPort = metroPort;

  await simulators.select(checkout, { udid: iphone.udid });

  expect(fake.calls).not.toContain(runStart);
  expect(fake.play.saved).toEqual([]);
  expect(fake.calls).toContain(`open ${iphone.udid} ${url}`);
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('opens the device without saving a Run when only an inferred target exists', async () => {
  const target = {
    ...expoTarget,
    run: { ...expoTarget.run, saved: false },
  };

  const { fake, simulators } = setup(false, [target]);

  await simulators.select(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
  expect(fake.calls).toEqual([`boot ${iphone.udid}`, `connect ${iphone.udid}`]);
});

it('only brings an app to the front when it is already connected to this Metro', async () => {
  const { fake, simulators } = setup();
  fake.play.appConnected = true;

  await simulators.play(checkout, { udid: iphone.udid });

  expect(fake.calls).toContain(`launch ${iphone.udid} ${expoTarget.bundleId}`);
  expect(fake.calls.some((call) => call.startsWith('terminate'))).toBe(false);
  expect(fake.calls.some((call) => call.startsWith('open '))).toBe(false);
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('ends a native build still running when the Server closes', async () => {
  const { fake, simulators } = setup();
  const release = fake.play.holdBuild();

  const playing = simulators.play(checkout, { udid: iphone.udid });

  await fake.play.buildStarted;
  void simulators.close();

  expect(fake.play.buildSignal?.aborted).toBe(true);
  release();
  await playing;
});

it('ends a native build still running when the viewer opens another device', async () => {
  const { fake, simulators } = setup();
  const release = fake.play.holdBuild();

  const playing = simulators.play(checkout, { udid: iphone.udid });

  await fake.play.buildStarted;
  const moving = simulators.select(checkout, { udid: secondIphone.udid });

  const [first] = fake.play.buildSignals;

  await vi.waitFor(() => expect(first?.aborted).toBe(true));
  release();
  await Promise.all([playing, moving]);
});

it('ends and opens nothing on a device another Checkout holds, so its app is never ended', async () => {
  const { fake, simulators } = setup();

  await simulators.play(otherCheckout, { udid: iphone.udid });
  fake.calls.length = 0;
  await simulators.play(checkout, { udid: iphone.udid });

  expect(fake.calls.some((call) => /terminate|open |build /u.test(call))).toBe(
    false,
  );
});

it('ends a failing install as a failed start at the build step, not left starting', async () => {
  const { fake, simulators } = setup();

  await simulators.play(checkout, { udid: iphone.udid });
  await simulators.play(checkout, { udid: secondIphone.udid });
  fake.play.devices.clear();
  fake.play.installFails = 'install refused';
  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    step: 'build',
    reason: 'install refused',
  });
});

it('ends a throwing store as a failed start, not left starting', async () => {
  const { fake, simulators } = setup();
  fake.play.storeFails = 'disk is full';

  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    reason: 'disk is full',
  });
});

it('refuses a device another Checkout held before a Server restart while its Metro still lists the app', async () => {
  const { fake, simulators } = setup();

  await simulators.play(otherCheckout, { udid: iphone.udid });

  // The Server restarts: nothing is remembered in memory, only what the store kept.
  const restarted = new Simulators(fake.input);
  fake.calls.length = 0;
  fake.play.holderActive = true;
  await restarted.play(checkout, { udid: iphone.udid });

  await expect(restarted.status(checkout)).resolves.toMatchObject({
    phase: {
      kind: 'failed',
      reason: expect.stringContaining(taken),
    },
  });
  expect(fake.calls).toEqual(['holds /other dev.argo.fixture iPhone 17 Pro']);
});

it('opens the device this Checkout’s build claimed when selecting after a Server restart, not the first booted one', async () => {
  const { fake, simulators } = setup();

  await simulators.play(otherCheckout, { udid: iphone.udid });
  await simulators.play(checkout, { udid: secondIphone.udid });

  // The Server restarts: only the store remembers which device this Checkout's build claimed.
  const restarted = new Simulators(fake.input);
  await restarted.select(checkout, {});

  await expect(restarted.status(checkout)).resolves.toMatchObject({
    selected: secondIphone.udid,
  });
});

it('takes a device another Checkout held before a restart once its Metro no longer lists the app', async () => {
  const { fake, simulators } = setup();

  await simulators.play(otherCheckout, { udid: iphone.udid });

  const restarted = new Simulators(fake.input);
  fake.play.holderActive = false;
  await restarted.play(checkout, { udid: iphone.udid });

  await expect(restarted.status(checkout)).resolves.toMatchObject({
    phase: { kind: 'live' },
  });
  expect(fake.calls).toContain(`claim ${iphone.udid} /checkout`);
});

it('builds again on Try again after a build failure, even when a cached build fits', async () => {
  const { fake, simulators } = setup();

  await simulators.play(checkout, { udid: iphone.udid });
  await simulators.rebuildNative(checkout);

  expect(builds(fake.calls)).toHaveLength(2);
});

it('keeps a running Metro when the custom build command has changed', async () => {
  const target = { ...expoTarget, buildCommand: 'pnpm build:ios' };
  const { fake, simulators } = setup(true, [target]);
  fake.play.runStale = true;

  await simulators.play(checkout, { udid: iphone.udid });

  expect(builds(fake.calls)).toEqual([]);
  expect(fake.calls).not.toContain(runStart);
  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    reason: 'Restart expo from Runs',
  });
});

it('opens a bare React Native app by launching it with this Checkout’s Metro address, not from a URL', async () => {
  const { fake, simulators } = setup(true, [bareTarget]);

  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
  expect(fake.play.builtKinds).toEqual(['react-native']);
  expect(fake.calls).toEqual([
    `claim ${iphone.udid} /checkout`,
    `boot ${iphone.udid}`,
    `connect ${iphone.udid}`,
    `build ${iphone.udid} ${bareTarget.root}`,
    // The build launched the app on the default Metro; it ends before it can stay attached there.
    `terminate ${iphone.udid} ${bareTarget.bundleId}`,
    `keep ${bareKey}`,
    'run.start metro',
    `connected ${metroPort} ${bareTarget.bundleId}`,
    `terminate ${iphone.udid} ${bareTarget.bundleId}`,
    `launch-on ${iphone.udid} ${bareTarget.bundleId} ${metroPort}`,
    `connected ${metroPort} ${bareTarget.bundleId}`,
  ]);
});

it('skips the native build for a JavaScript-only edit and rebuilds a native change, as for Expo', async () => {
  const { fake, simulators } = setup(true, [bareTarget]);

  await simulators.play(checkout, { udid: iphone.udid });
  await simulators.play(checkout, { udid: iphone.udid });

  expect(builds(fake.calls)).toHaveLength(1);

  fake.play.fingerprint = 'hash-2';
  await simulators.play(checkout, { udid: iphone.udid });

  expect(builds(fake.calls)).toHaveLength(2);

  fake.play.fingerprint = undefined;
  await simulators.play(checkout, { udid: iphone.udid });

  expect(builds(fake.calls)).toHaveLength(3);
});

it('reuses one bare build for Checkouts whose Metros run on different ports, since the port is given at launch', async () => {
  const { fake, simulators } = setup(true, [bareTarget]);
  const other = new Simulators(fake.input);

  await simulators.play(checkout, { udid: iphone.udid });
  fake.play.metroResult = {
    ready: true,
    name: 'metro',
    url: 'http://localhost:9202',
    port: 9202,
  };
  // The app on the first device is not the one on the second.
  fake.play.appConnected = false;
  await other.play(otherCheckout, { udid: secondIphone.udid });

  expect(builds(fake.calls)).toHaveLength(1);
  expect(fake.calls).toContain(
    `install ${secondIphone.udid} /cache/${bareTarget.bundleId}.app`,
  );
  expect(fake.calls).toContain(
    `launch-on ${iphone.udid} ${bareTarget.bundleId} ${metroPort}`,
  );
  expect(fake.calls).toContain(
    `launch-on ${secondIphone.udid} ${bareTarget.bundleId} 9202`,
  );
  await expect(phaseOf(simulators)).resolves.toEqual({ kind: 'live' });
});

it('never overwrites a bare app another Checkout shows on the device', async () => {
  const { fake, simulators } = setup(true, [bareTarget]);

  await simulators.play(otherCheckout, { udid: iphone.udid });
  fake.calls.length = 0;
  await simulators.play(checkout, { udid: iphone.udid });

  await expect(phaseOf(simulators)).resolves.toMatchObject({
    kind: 'failed',
    reason: expect.stringContaining(taken),
  });
  expect(fake.calls).toEqual([]);
});

it('saves a chosen bare app’s command as a Run Configuration of its own toolchain', async () => {
  const unsaved = {
    ...bareTarget,
    source: 'script' as const,
    run: { ...bareTarget.run, saved: false },
  };

  const { fake, simulators } = setup(true, [unsaved]);

  await simulators.play(checkout, { udid: iphone.udid });

  expect(fake.play.savedKinds).toEqual(['react-native']);
});

it('does not reuse a build of another app or build command that has the same native fingerprint', async () => {
  const { fake, simulators } = setup(true, [bareTarget]);

  await simulators.play(checkout, { udid: iphone.udid });

  fake.app.current = expoApp(true, [
    { ...bareTarget, bundleId: 'dev.argo.other' },
  ]);
  await simulators.play(checkout, { udid: secondIphone.udid });

  fake.app.current = expoApp(true, [
    { ...bareTarget, buildCommand: 'pnpm ios:build' },
  ]);
  await simulators.play(checkout, { udid: secondIphone.udid });

  expect(builds(fake.calls)).toHaveLength(3);
});
