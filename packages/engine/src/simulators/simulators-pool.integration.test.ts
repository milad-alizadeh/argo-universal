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

const mine = { projectId: 'project', checkoutPath: '/mine' };

const theirs = { projectId: 'project', checkoutPath: '/theirs' };

type StubPool = DevicePool & { released: string[]; closed: number };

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

  return {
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
    sweep: async () => {},
  };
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
  const fake = createFakeSimulators([iphone, secondIphone, ipad], {
    bundleId: 'dev.argo.fixture',
    build: 'installed',
    metro: { runName: 'expo', ready: true },
  });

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

it("marks each pool device with who holds it, and leaves the person's own devices unmarked", async () => {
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
      [iphone.udid, undefined],
    ]),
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
  const fake = createFakeSimulators([iphone, secondIphone, ipad], {
    bundleId: 'dev.argo.fixture',
    build: 'installed',
    metro: { runName: 'expo', ready: true },
  });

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
