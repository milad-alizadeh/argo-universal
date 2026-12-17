import type { SimulatorDeviceUse } from '@repo/contracts';
import { expect, it } from 'vitest';
import {
  createFakeSimulators,
  ipad,
  iphone,
  secondIphone,
} from '#mocks/fake-simulators';
import type { RunCheckout } from '../runs';
import { holderKey } from './simulator-pool-plan';
import type { DevicePool, HolderNames } from './simulator-ports';
import { Simulators } from './simulators';

const fixtureApp = {
  bundleId: 'dev.argo.fixture',
  build: 'installed' as const,
  metro: { runName: 'expo', ready: true },
};

const mine = { projectId: 'project', checkoutPath: '/mine' };

const theirs = { projectId: 'project', checkoutPath: '/theirs' };

type StubPool = DevicePool & {
  released: string[];
  closed: number;
  // What the last sweep was told of each Checkout: whether its Simulator is in use, and whether a Session owns it.
  swept?: (checkout: RunCheckout) => boolean;
  ownedOnSweep?: (checkout: RunCheckout) => boolean;
  // What the Simulators told the pool to call when it ends a lease by itself.
  observed?: Parameters<NonNullable<DevicePool['observe']>>[0];
};

// A pool whose devices are the second iPhone and the iPad; the first iPhone, booted, is the person's own.
function stubPool(): StubPool {
  const leases = new Map<string, { checkout: RunCheckout; udid: string }>();
  const released: string[] = [];
  let closed = 0;
  const pooled = [secondIphone.udid, ipad.udid];

  const lease = async (checkout: RunCheckout): Promise<string> => {
    const held = leases.get(holderKey(checkout))?.udid;
    const taken = new Set([...leases.values()].map(({ udid }) => udid));
    const udid = held ?? pooled.find((free) => !taken.has(free));

    if (!udid) throw new Error('No device');

    leases.set(holderKey(checkout), { checkout, udid });

    return udid;
  };

  const stub: StubPool = {
    released,
    get closed() {
      return closed;
    },
    close: async () => {
      closed += 1;
    },
    lease,
    leased: async (checkout) => leases.get(holderKey(checkout))?.udid,
    holder: async (udid) =>
      [...leases.values()].find((held) => held.udid === udid)?.checkout,
    owns: async (udid) => pooled.includes(udid),
    release: async (checkout) => {
      const udid = leases.get(holderKey(checkout))?.udid;

      leases.delete(holderKey(checkout));

      if (udid) released.push(udid);

      return udid;
    },
    observe: (use) => {
      stub.observed = use;
    },
    sweep: async (busy, owned) => {
      stub.swept = busy;
      stub.ownedOnSweep = owned;
    },
  };

  return stub;
}

const mineTitle = 'Fix onboarding dots';

// Names the holder by its path, and gives `/mine` a Session.
const holders: HolderNames = {
  of: async ({ checkoutPath }) => ({
    project: 'Argo',
    session: checkoutPath === mine.checkoutPath ? mineTitle : null,
    checkout: checkoutPath.slice(1),
  }),
};

interface Setup {
  fake: ReturnType<typeof createFakeSimulators>;
  pool: StubPool;
  simulators: Simulators;
}

const setup = (): Setup => {
  const fake = createFakeSimulators([iphone, secondIphone, ipad], fixtureApp);
  const pool = stubPool();
  const simulators = new Simulators({ ...fake.input, pool, holders });

  return { fake, pool, simulators };
};

it("opens a leased pool device, never the person's booted iPhone, when no device is named", async () => {
  const { simulators } = setup();

  await simulators.select(mine, {});
  await simulators.select(theirs, {});

  expect((await simulators.status(mine)).selected).toBe(secondIphone.udid);
  expect((await simulators.status(theirs)).selected).toBe(ipad.udid);
});

it('refuses a named device another Checkout leases, and opens a person-named device of its own', async () => {
  const { simulators } = setup();

  await simulators.select(theirs, {});

  await expect(
    simulators.select(mine, { udid: secondIphone.udid }),
  ).rejects.toThrow('Another Checkout leases that device');

  await simulators.select(mine, { udid: iphone.udid });
  expect((await simulators.status(mine)).selected).toBe(iphone.udid);
});

it('closes the link and returns the device when the lease ends', async () => {
  const { fake, pool, simulators } = setup();

  await simulators.select(mine, {});
  await simulators.leases.release(mine);

  expect(await simulators.status(mine)).toMatchObject({
    selected: null,
    phase: null,
  });
  expect(fake.links.every((link) => link.isClosed())).toBe(true);
  expect(pool.released).toEqual([secondIphone.udid]);
});

it("ends the lease when the app's Run stops, and not for another Run", async () => {
  const { pool, simulators } = setup();

  await simulators.select(mine, {});
  await simulators.leases.runStopped(mine, 'storybook');
  expect(pool.released).toEqual([]);

  await simulators.leases.runStopped(mine, 'expo');
  expect(pool.released).toEqual([secondIphone.udid]);
});

it('counts a lease as in use only while a viewer watches its video, not while its link is merely up', async () => {
  const { simulators, pool } = setup();

  await simulators.select(mine, {});
  expect((await simulators.status(mine)).phase?.kind).toBe('live');

  await simulators.leases.sweep();
  expect(pool.swept?.(mine)).toBe(false);

  const watching = new AbortController();
  const video = simulators.frames(mine, watching.signal);
  const firstFrame = video.next();

  await simulators.leases.sweep();
  expect(pool.swept?.(mine)).toBe(true);

  watching.abort();
  await firstFrame.catch(() => void 0);
  await video.return(undefined);

  await simulators.leases.sweep();
  expect(pool.swept?.(mine)).toBe(false);
});

it('tells the sweep which Checkouts no open Session owns any more', async () => {
  const { fake } = setup();
  const pool = stubPool();

  const simulators = new Simulators({
    ...fake.input,
    pool,
    holders,
    owners: {
      hasSession: ({ checkoutPath }) => checkoutPath === mine.checkoutPath,
    },
  });

  await simulators.leases.sweep();

  expect(pool.ownedOnSweep?.(mine)).toBe(true);
  expect(pool.ownedOnSweep?.(theirs)).toBe(false);
});

it('closes the viewer when the pool ends its lease by itself, and leaves a device the person named', async () => {
  const { fake, pool, simulators } = setup();

  await simulators.select(mine, {});
  pool.observed?.ended(mine, secondIphone.udid);

  expect(await simulators.status(mine)).toMatchObject({
    selected: null,
    phase: null,
  });
  expect(fake.links.every((link) => link.isClosed())).toBe(true);

  await simulators.select(theirs, { udid: iphone.udid });
  pool.observed?.ended(theirs, ipad.udid);

  expect((await simulators.status(theirs)).selected).toBe(iphone.udid);
});

it('lends the same device to each lease call', async () => {
  const { simulators } = setup();

  expect(await simulators.leases.lease(mine)).toBe(secondIphone.udid);
  expect(await simulators.leases.lease(mine)).toBe(secondIphone.udid);
});

it("opens the leased device in the Checkout's viewer", async () => {
  const { fake, simulators } = setup();

  await simulators.leases.lease(mine);

  await expect
    .poll(async () => simulators.status(mine))
    .toMatchObject({ selected: secondIphone.udid, phase: { kind: 'live' } });

  await simulators.leases.lease(mine);
  expect(fake.links).toHaveLength(1);
});

it('opens a named pool device no Checkout leases', async () => {
  const { simulators } = setup();

  await simulators.select(mine, { udid: ipad.udid });

  expect((await simulators.status(mine)).selected).toBe(ipad.udid);
});

it('boots a leased device before it hands out its UDID', async () => {
  const { fake, simulators } = setup();

  await simulators.leases.lease(mine);

  expect(fake.calls).toContain(`boot ${secondIphone.udid}`);
});

it('asks the pool to shut down its free devices when the Server closes', async () => {
  const { pool, simulators } = setup();

  await simulators.close();

  expect(pool.closed).toBe(1);
});

it('marks each pool device with who holds it', async () => {
  const { simulators } = setup();

  await simulators.select(mine, {});
  await simulators.select(theirs, {});
  await simulators.leases.release(theirs);

  const use = async (checkout: RunCheckout): Promise<unknown[]> =>
    (await simulators.status(checkout)).devices.map((device) => [
      device.udid,
      device.use,
    ]);

  expect(await use(mine)).toEqual(
    expect.arrayContaining([
      [
        secondIphone.udid,
        {
          kind: 'leased',
          project: 'Argo',
          session: mineTitle,
          checkout: 'mine',
          current: true,
        },
      ],
      [ipad.udid, { kind: 'spare' }],
      [iphone.udid, { kind: 'outside' }],
    ]),
  );
});

const withoutPool = (): Simulators => {
  const fake = createFakeSimulators([iphone, secondIphone], fixtureApp);

  return new Simulators({
    ...fake.input,
    pool: { ...stubPool(), owns: async () => false },
    holders,
  });
};

const useOf = async (
  simulators: Simulators,
  udid: string,
): Promise<SimulatorDeviceUse | undefined> =>
  (await simulators.status(mine)).devices.find((one) => one.udid === udid)?.use;

it('marks a booted device the pool does not own as booted outside Argo', async () => {
  expect(await useOf(withoutPool(), iphone.udid)).toEqual({ kind: 'outside' });
});

it("leaves a shut-down device of the person's unmarked", async () => {
  expect(await useOf(withoutPool(), secondIphone.udid)).toBeUndefined();
});

it('shuts down a Simulator booted outside Argo that this Checkout never opened', async () => {
  const { fake, simulators } = setup();

  await simulators.shutdown(mine, iphone.udid);

  expect(fake.calls).toContain(`shutdown ${iphone.udid}`);
});

it('refuses to shut down a pool device this Checkout does not hold', async () => {
  const { simulators } = setup();

  await expect(simulators.shutdown(mine, ipad.udid)).rejects.toThrow(
    'This Checkout has not opened that Simulator',
  );
});

it("tells another Checkout's device from this one's, and names a holder with no Session by its Checkout", async () => {
  const { simulators } = setup();

  await simulators.select(mine, {});
  await simulators.select(theirs, {});

  const devices = (await simulators.status(theirs)).devices;

  expect(devices.find(({ udid }) => udid === secondIphone.udid)?.use).toEqual({
    kind: 'leased',
    project: 'Argo',
    session: mineTitle,
    checkout: 'mine',
    current: false,
  });
  expect(devices.find(({ udid }) => udid === ipad.udid)?.use).toEqual({
    kind: 'leased',
    project: 'Argo',
    session: null,
    checkout: 'theirs',
    current: true,
  });
});

const third = { projectId: 'project', checkoutPath: '/third' };

it('shows why on the failure card when the pool has no device to lend', async () => {
  const { simulators } = setup();

  await simulators.select(mine, {});
  await simulators.select(theirs, {});
  await expect(simulators.select(third, {})).rejects.toThrow('No device');

  expect((await simulators.status(third)).phase).toEqual({
    kind: 'failed',
    step: 'boot',
    reason: 'No device',
    runName: null,
  });
});

it('shows the device step while the lease waits for a free device', async () => {
  const fake = createFakeSimulators([iphone, secondIphone, ipad], fixtureApp);
  const pool = stubPool();
  let lend: ((udid: string) => void) | undefined;

  const waiting: DevicePool = {
    ...pool,
    lease: () =>
      new Promise((resolve) => {
        lend = resolve;
      }),
  };

  const simulators = new Simulators({ ...fake.input, pool: waiting, holders });
  const opened = simulators.select(mine, {});

  await expect
    .poll(async () => (await simulators.status(mine)).phase)
    .toMatchObject({
      kind: 'starting',
      steps: expect.arrayContaining([
        expect.objectContaining({ step: 'boot', state: 'current' }),
      ]),
    });

  lend?.(secondIphone.udid);
  await opened;
  expect((await simulators.status(mine)).selected).toBe(secondIphone.udid);
});

const atCap = { held: 3, cap: 3, refusedAt: 120_000 };

interface CappedPool {
  pool: DevicePool;
  boot: () => void;
  lend: (udid: string) => void;
}

// A pool held at the Mac's cap: each lease reports the wait, then boots and lends when the test says so.
function cappedPool(): CappedPool {
  const pool = stubPool();
  let progress: Parameters<DevicePool['lease']>[1];
  let lend: ((udid: string) => void) | undefined;

  return {
    pool: {
      ...pool,
      lease: (_checkout, reported) => {
        progress = reported;
        reported?.waiting(atCap);

        return new Promise((resolve) => {
          lend = resolve;
        });
      },
    },
    boot: () => progress?.booting(),
    lend: (udid) => lend?.(udid),
  };
}

it('shows the wait while the Mac is at its cap, then the device step once the lease is lent', async () => {
  const fake = createFakeSimulators([iphone, secondIphone, ipad], fixtureApp);
  const capped = cappedPool();

  const simulators = new Simulators({
    ...fake.input,
    pool: capped.pool,
    holders,
  });

  const opened = simulators.select(mine, {});

  await expect
    .poll(async () => (await simulators.status(mine)).phase)
    .toEqual({ kind: 'waiting', ...atCap });

  capped.boot();
  expect((await simulators.status(mine)).phase).toMatchObject({
    kind: 'starting',
    steps: expect.arrayContaining([
      expect.objectContaining({ step: 'boot', state: 'current' }),
    ]),
  });

  capped.lend(secondIphone.udid);
  await opened;
  expect((await simulators.status(mine)).selected).toBe(secondIphone.udid);
});

it('shows the wait when Try again follows a refused lease', async () => {
  const fake = createFakeSimulators([iphone, secondIphone, ipad], fixtureApp);
  const capped = cappedPool();
  let refuse = true;

  const pool: DevicePool = {
    ...capped.pool,
    lease: (checkout, progress) =>
      refuse
        ? Promise.reject(new Error('This Mac has 3 Simulators in use'))
        : capped.pool.lease(checkout, progress),
  };

  const simulators = new Simulators({ ...fake.input, pool, holders });

  await expect(simulators.select(mine, {})).rejects.toThrow('in use');
  expect((await simulators.status(mine)).phase?.kind).toBe('failed');

  refuse = false;
  void simulators.select(mine, {});

  await expect
    .poll(async () => (await simulators.status(mine)).phase)
    .toEqual({ kind: 'waiting', ...atCap });
});
