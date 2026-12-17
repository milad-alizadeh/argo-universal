import { expect, it } from 'vitest';
import {
  type PoolHost,
  type PoolRegistry,
  SimulatorPool,
} from './simulator-pool';
import {
  emptyRecord,
  type PoolDevice,
  type PoolRecord,
} from './simulator-pool-plan';
import type { LeaseUse, LeaseWait } from './simulator-ports';

const template = { deviceType: 'iPhone-18-Pro', runtime: 'iOS-27-2' };

interface FakeMac {
  host: PoolHost;
  registry: PoolRegistry;
  calls: string[];
  devices: PoolDevice[];
  record: () => PoolRecord;
  // What the Mac reports; a test changes it to make the machine busy.
  machine: { load: number; freeMemoryPercent: number; reads: number };
  // How many boots ran at once at most, and the pause a boot takes.
  boots: { active: number; most: number };
}

// A Mac's `simctl` in memory, recording what the pool asked of it.
function fakeMac(devices: PoolDevice[] = []): FakeMac {
  const calls: string[] = [];
  let made = 0;
  let record: PoolRecord = emptyRecord();

  const machine = { load: 1, freeMemoryPercent: 80, reads: 0 };
  const boots = { active: 0, most: 0 };

  const power = (udid: string, booted: boolean): void => {
    const device = devices.find((listed) => listed.udid === udid);

    if (device) device.booted = booted;
  };

  const host: PoolHost = {
    list: async () => devices.map((device) => ({ ...device })),
    template: async () => template,
    create: async (name) => {
      made += 1;

      const udid = `NEW${made}`;

      devices.push({ udid, name, booted: false, ...template });
      calls.push(`create ${udid}`);

      return udid;
    },
    // A boot takes a moment, and the device is booted only once it is done.
    boot: async (udid) => {
      calls.push(`boot ${udid}`);
      boots.active += 1;
      boots.most = Math.max(boots.most, boots.active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      boots.active -= 1;
      power(udid, true);
    },
    machine: async () => {
      machine.reads += 1;

      return { ...machine };
    },
    shutdown: async (udid) => {
      calls.push(`shutdown ${udid}`);
      power(udid, false);
    },
    remove: async (udid) => {
      calls.push(`remove ${udid}`);
      devices.splice(
        devices.findIndex((device) => device.udid === udid),
        1,
      );
    },
    clear: async ({ udid, booted }) => {
      calls.push(`${booted ? 'uninstall' : 'erase'} ${udid}`);
    },
  };

  const registry: PoolRegistry = {
    read: async () => structuredClone(record),
    write: async (next) => {
      record = structuredClone(next);
    },
  };

  return {
    host,
    registry,
    calls,
    devices,
    record: () => record,
    machine,
    boots,
  };
}

const person: PoolDevice = {
  udid: 'PERSON',
  name: 'iPhone 18 Pro',
  booted: true,
  ...template,
};

const poolOne = 'Argo Pool 1';

const createFirst = 'create NEW1';

const bootFirst = 'boot NEW1';

const first = { projectId: 'p', checkoutPath: '/first' };

const second = { projectId: 'p', checkoutPath: '/second' };

const settled = async (pool: SimulatorPool): Promise<void> => {
  // Settling queues behind the lease; a sweep queues behind that.
  await pool.holder('none');
  await new Promise((resolve) => setTimeout(resolve, 0));
};

// Sweeps as the Simulators would, having told the pool how each Checkout uses its lease.
const sweepWith = (
  pool: SimulatorPool,
  use: Partial<LeaseUse>,
): Promise<void> => {
  pool.observe(use);

  return pool.sweep();
};

const bootedSpares = {
  spares: 2,
  keep: 3,
  spareState: 'booted' as const,
  maxLeased: 10,
};

it('boots the first lease, then makes one shut-down spare and boots nothing else', async () => {
  const mac = fakeMac([person]);

  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  expect(await pool.lease(first)).toBe('NEW1');
  expect(mac.devices.find(({ udid }) => udid === 'NEW1')?.booted).toBe(true);
  await sweepWith(pool, { busy: () => true });

  expect(mac.calls).toEqual([createFirst, bootFirst, 'create NEW2']);
  expect(await pool.holder('NEW1')).toEqual(first);
  expect(await pool.holder(person.udid)).toBeUndefined();
});

it('boots booted spares one at a time, each finished before the next', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: bootedSpares,
  });

  await pool.lease(first);
  await sweepWith(pool, { busy: () => true });

  expect(mac.calls).toEqual([
    createFirst,
    bootFirst,
    'create NEW2',
    'boot NEW2',
    'create NEW3',
    'boot NEW3',
  ]);
  expect(mac.boots.most).toBe(1);
});

it('boots no spare while the load is high or memory is low, and a lease still boots', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: bootedSpares,
  });

  mac.machine.load = 31;
  await pool.lease(first);
  await sweepWith(pool, { busy: () => true });
  mac.machine.load = 1;
  mac.machine.freeMemoryPercent = 24;
  await sweepWith(pool, { busy: () => true });

  expect(mac.calls.filter((call) => call.startsWith('boot'))).toEqual([
    bootFirst,
  ]);

  mac.machine.freeMemoryPercent = 25;
  await sweepWith(pool, { busy: () => true });

  expect(mac.calls.filter((call) => call.startsWith('boot'))).toEqual([
    bootFirst,
    'boot NEW2',
    'boot NEW3',
  ]);
});

it('boots a waiting lease before the next spare', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: bootedSpares,
  });

  await pool.lease(first);

  // A spare is booting; the second lease arrives meanwhile.
  await new Promise((resolve) => setTimeout(resolve, 1));
  await pool.lease(second);

  const before = [...mac.calls];

  await sweepWith(pool, { busy: () => true });

  expect(before).not.toContain('boot NEW3');
});

it('lends a warm spare to the next Checkout and the same device to the same one', async () => {
  const mac = fakeMac();
  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  await pool.lease(first);
  await settled(pool);

  expect(await pool.lease(second)).toBe('NEW2');
  expect(await pool.lease(first)).toBe('NEW1');
});

it('clears a released device and lends it again without making another', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { spares: 0, keep: 1 },
  });

  const udid = await pool.lease(first);
  await mac.host.boot(udid);

  expect(await pool.release(first)).toBe(udid);
  expect(await pool.holder(udid)).toBeUndefined();
  expect(await pool.lease(second)).toBe(udid);
  expect(mac.calls.filter((call) => call.startsWith('create'))).toEqual([
    createFirst,
  ]);
  expect(mac.calls).toContain(`uninstall ${udid}`);
});

it('erases a released device that was shut down', async () => {
  const mac = fakeMac();
  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  await pool.lease(first);
  await mac.host.shutdown('NEW1');
  await pool.release(first);

  expect(mac.calls).toContain('erase NEW1');
});

it('deletes a device it could not clear rather than lending it on', async () => {
  const mac = fakeMac();

  mac.host.clear = async (): Promise<void> => {
    throw new Error('uninstall failed');
  };

  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  await pool.lease(first);
  await pool.release(first);

  expect(mac.calls).toContain('remove NEW1');
  expect(await pool.owns('NEW1')).toBe(false);
});

it('ends idle leases on a sweep, but not one whose Simulator is in use', async () => {
  let now = 0;
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    now: (): number => now,
    settings: { idleMs: 1000 },
  });

  await pool.lease(first);
  await pool.lease(second);
  now = 5000;
  await sweepWith(pool, {
    busy: (checkout) => checkout.checkoutPath === first.checkoutPath,
  });

  expect(await pool.holder('NEW1')).toEqual(first);
  expect(await pool.holder('NEW2')).toBeUndefined();
});

it('ends the lease of a Checkout no Session owns any more on a sweep, however recently it was used', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });
  const ended: string[] = [];

  pool.observe({ ended: ({ checkoutPath }) => void ended.push(checkoutPath) });

  await pool.lease(first);
  await pool.lease(second);
  await sweepWith(pool, {
    inSession: (checkout) => checkout.checkoutPath === first.checkoutPath,
  });

  expect(await pool.holder('NEW1')).toEqual(first);
  expect(await pool.holder('NEW2')).toBeUndefined();
  expect(mac.calls).toContain('uninstall NEW2');
  expect(ended).toEqual([second.checkoutPath]);
});

it('shuts the spares down once no lease has been used for a while', async () => {
  let now = 0;
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    now: (): number => now,
    settings: { ...bootedSpares, idleMs: 1000, coolMs: 2000 },
  });

  await pool.lease(first);
  await settled(pool);
  now = 10_000;
  await pool.sweep();

  expect(mac.devices.filter(({ booted }) => booted)).toEqual([]);
  expect(mac.devices.length).toBeLessThanOrEqual(3);
});

it("deletes old hand-made Argo devices but never the person's or stock ones", async () => {
  const old = Date.parse('2026-12-01T00:00:00Z');

  const mac = fakeMac([
    {
      udid: 'QA',
      name: 'Argo 2891 Blind QA',
      booted: false,
      lastUsedAt: old,
      ...template,
    },
    {
      udid: 'STOCK',
      name: 'iPhone 18 Pro',
      booted: false,
      lastUsedAt: old,
      ...template,
    },
    {
      udid: 'BUSY',
      name: 'Argo Composer QA',
      booted: true,
      lastUsedAt: old,
      ...template,
    },
  ]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    now: (): number => Date.parse('2026-12-05T00:00:00Z'),
  });

  await pool.sweep();

  expect(mac.devices.map(({ udid }) => udid)).toEqual(['STOCK', 'BUSY']);
});

it('forgets a pool device deleted outside the Engine', async () => {
  const mac = fakeMac();
  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  await pool.lease(first);
  mac.devices.length = 0;
  await pool.sweep();

  expect(mac.record().leases).toEqual([]);
  expect(mac.record().devices.map(({ udid }) => udid)).not.toContain('NEW1');
});

it('lends one device per Checkout when two lease at once', async () => {
  const mac = fakeMac();
  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  const [a, b] = await Promise.all([pool.lease(first), pool.lease(second)]);

  expect(a).not.toBe(b);
});

it('keeps planning the other devices when one fails', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { spares: 0, keep: 0 },
  });

  await pool.lease(first);
  await pool.lease(second);

  const remove = mac.host.remove;

  mac.host.remove = async (udid): Promise<void> => {
    if (udid === 'NEW1') throw new Error('busy');

    await remove(udid);
  };

  await pool.release(first);
  await pool.release(second);
  await pool.sweep();

  expect(await pool.owns('NEW1')).toBe(true);
  expect(await pool.owns('NEW2')).toBe(false);
});

it('holds a lease beyond the cap until another ends, without booting a device for it', async () => {
  const mac = fakeMac();
  const third = { projectId: 'p', checkoutPath: '/third' };

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 2, spares: 0, keep: 0 },
  });

  const waiting = Promise.all([
    pool.lease(first),
    pool.lease(second),
    pool.lease(third),
  ]);

  let leased: string[] | undefined;

  void waiting.then((udids) => (leased = udids));
  await new Promise((resolve) => setTimeout(resolve, 30));

  expect(leased).toBeUndefined();
  expect(mac.calls.filter((call) => call.startsWith('boot'))).toHaveLength(2);
  expect(mac.devices.filter(({ booted }) => booted)).toHaveLength(2);

  await pool.release(first);

  expect(await waiting).toHaveLength(3);
  expect(mac.boots.most).toBe(1);
});

it('refuses a lease still held up past the wait, saying why', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 1, leaseWaitMs: 20, spares: 0, keep: 0 },
  });

  await pool.lease(first);

  await expect(pool.lease(second)).rejects.toThrow(
    /has 1 Simulators in use, booted or leased, and allows 1/u,
  );
  expect(await pool.lease(first)).toBe('NEW1');
});

it("lends the stalest idle lease's device at the cap rather than making the lease wait", async () => {
  let now = 0;
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    now: (): number => now,
    settings: { maxLeased: 2, spares: 0, keep: 0, activeMs: 1000 },
  });

  const ended: string[] = [];

  pool.observe({ ended: ({ checkoutPath }) => void ended.push(checkoutPath) });

  await pool.lease(first);
  now = 100;
  await pool.lease(second);
  now = 5000;

  expect(await pool.lease(third)).toBe('NEW1');
  expect(ended).toEqual([first.checkoutPath]);
  expect(await pool.holder('NEW1')).toEqual(third);
  expect(await pool.leased(first)).toBeUndefined();
  expect(await pool.holder('NEW2')).toEqual(second);
  expect(mac.calls).toContain('uninstall NEW1');
  expect(mac.calls.filter((call) => call.startsWith('create'))).toHaveLength(2);
});

const third = { projectId: 'p', checkoutPath: '/third' };

// Two leases at a cap of two, `first`'s from time 0 and `second`'s from 100, and a clock the test moves.
async function fullPool(
  use: Partial<LeaseUse>,
): Promise<{ pool: SimulatorPool; at: (ms: number) => void }> {
  let now = 0;
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    now: (): number => now,
    settings: {
      maxLeased: 2,
      leaseWaitMs: 20,
      spares: 0,
      keep: 0,
      activeMs: 1000,
    },
  });

  pool.observe(use);
  await pool.lease(first);
  now = 100;
  await pool.lease(second);

  const at = (ms: number): void => {
    now = ms;
  };

  return { pool, at };
}

it('takes over the lease of a Checkout no Session uses, however recently it was used', async () => {
  const { pool, at } = await fullPool({
    inSession: (checkout) => checkout.checkoutPath !== second.checkoutPath,
  });

  at(200);

  expect(await pool.lease(third)).toBe('NEW2');
});

it('keeps a lease whose Simulator is in use at the cap, however long since it was leased', async () => {
  const { pool, at } = await fullPool({
    busy: (checkout) => checkout.checkoutPath === first.checkoutPath,
  });

  at(5000);
  await pool.lease(third);

  expect(await pool.holder('NEW1')).toEqual(first);
});

it('refuses at the cap while every lease was used within the last while', async () => {
  const { pool, at } = await fullPool({});

  at(900);

  await expect(pool.lease(third)).rejects.toThrow(
    /call simulator\.lease again/u,
  );
});

it('refuses only when every lease is in use, telling the Agent to wait and lease again without asking the person', async () => {
  const mac = fakeMac([lane('LANE1', 'Silverstone')]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 2, leaseWaitMs: 20, spares: 0, keep: 0 },
  });

  await pool.lease(first);

  await expect(pool.lease(second)).rejects.toThrow(
    /call simulator\.lease again.*do not ask the person about Simulators/u,
  );
});

it('reports what holds a lease up at the cap, then its boot once another lease ends', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 1, spares: 0, keep: 0 },
  });

  await pool.lease(first);

  const seen: (LeaseWait | 'booting')[] = [];

  const waiting = pool.lease(second, {
    waiting: (wait) => seen.push(wait),
    booting: () => seen.push('booting'),
  });

  await expect.poll(() => seen.length).toBeGreaterThan(0);
  expect(seen[0]).toEqual({
    held: 1,
    cap: 1,
    refusedAt: expect.any(Number),
  });

  await pool.release(first);
  await waiting;

  expect(seen.at(-1)).toBe('booting');
});

it('gives back a lease whose device would not boot', async () => {
  const mac = fakeMac();

  mac.host.boot = async (): Promise<void> => {
    throw new Error('boot failed');
  };

  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  await expect(pool.lease(first)).rejects.toThrow('boot failed');
  expect(await pool.leased(first)).toBeUndefined();
});

const bootedUdids = (mac: FakeMac): string[] =>
  mac.devices.filter(({ booted }) => booted).map(({ udid }) => udid);

const lane = (udid: string, name: string): PoolDevice => ({
  ...person,
  udid,
  name,
});

it('counts every booted Simulator on the Mac against the cap once it holds one, whoever booted it', async () => {
  const mac = fakeMac([lane('LANE1', 'Silverstone'), lane('LANE2', 'Baku')]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 2, leaseWaitMs: 20, spares: 0, keep: 0 },
  });

  // Nothing of this Server's is in use, so the first lease goes ahead beside the two booted outside it.
  expect(await pool.lease(first)).toBe('NEW1');

  await expect(pool.lease(second)).rejects.toThrow(
    /has 3 Simulators in use, booted or leased, and allows 2/u,
  );
  expect(mac.calls).toEqual([createFirst, bootFirst]);
});

it('names the Simulators booted outside Argo in the refusal', async () => {
  const mac = fakeMac([lane('LANE1', 'Silverstone'), lane('LANE2', 'Baku')]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 2, leaseWaitMs: 20, spares: 0, keep: 0 },
  });

  await pool.lease(first);

  await expect(pool.lease(second)).rejects.toThrow(
    /booted outside Argo: Silverstone, Baku/u,
  );
});

it('allows three Simulators in use on this Mac by default, and holds the fourth back', async () => {
  const mac = fakeMac([lane('LANE1', 'Silverstone')]);
  const third = { projectId: 'p', checkoutPath: '/third' };

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { leaseWaitMs: 20, spares: 0, keep: 0 },
  });

  // One booted outside Argo and two leases: three in use, which the default cap allows.
  expect(await pool.lease(first)).toBe('NEW1');
  expect(await pool.lease(second)).toBe('NEW2');

  await expect(pool.lease(third)).rejects.toThrow(
    /has 3 Simulators in use, booted or leased, and allows 3/u,
  );
});

it('leases while the Mac is under the cap with a Simulator of someone else booted', async () => {
  const mac = fakeMac([person]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 2, spares: 0, keep: 0 },
  });

  expect(await pool.lease(first)).toBe('NEW1');
  expect(bootedUdids(mac)).toEqual([person.udid, 'NEW1']);
});

it('boots no spare once the Mac holds as many booted Simulators as the cap', async () => {
  const mac = fakeMac([person]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { ...bootedSpares, maxLeased: 2 },
  });

  await pool.lease(first);
  await sweepWith(pool, { busy: () => true });

  expect(mac.calls.filter((call) => call.startsWith('boot'))).toEqual([
    bootFirst,
  ]);
});

it('shuts down the free devices it booted when the Server closes, not leased ones or another Server’s', async () => {
  const mac = fakeMac([person]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: bootedSpares,
  });

  await pool.lease(first);
  await sweepWith(pool, { busy: () => true });
  expect(bootedUdids(mac)).toEqual([person.udid, 'NEW1', 'NEW2', 'NEW3']);

  await pool.close();

  expect(bootedUdids(mac)).toEqual([person.udid, 'NEW1']);
});

it('shuts down booted devices a dead Server left, but never its own or a device nobody listed', async () => {
  const mac = fakeMac([
    person,
    { ...person, udid: 'DEAD1', name: poolOne },
    { ...person, udid: 'DEAD2', name: 'Argo Pool 2', booted: false },
  ]);

  const servers = {
    register: async (): Promise<void> => {},
    reap: async (handle: (udids: string[]) => Promise<void>): Promise<void> => {
      await handle(['DEAD1', 'DEAD2', 'NEW1', 'GONE']);
    },
  };

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    servers,
    settings: { maxLeased: 10 },
  });

  await pool.lease(first);
  await sweepWith(pool, { busy: () => true });

  expect(mac.calls).toContain('shutdown DEAD1');
  expect(mac.calls).not.toContain('shutdown DEAD2');
  expect(mac.calls).not.toContain('shutdown NEW1');
  expect(bootedUdids(mac)).toEqual([person.udid, 'NEW1']);
});

it('tells the Mac about the Server once it makes its first device', async () => {
  const mac = fakeMac();
  let registered = 0;

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    servers: {
      register: async (): Promise<void> => {
        registered += 1;
      },
      reap: async (): Promise<void> => {},
    },
  });

  await sweepWith(pool, { busy: () => true });
  expect(registered).toBe(0);

  await pool.lease(first);
  await pool.lease(second);
  expect(registered).toBe(1);
});

it('lets the Mac settle after a boot before the next one, but only for so long', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { settleMs: 80, spares: 0, keep: 0, maxLeased: 10 },
  });

  await pool.lease(first);

  // The Mac never calms, so the second boot is held back, checking, until the wait runs out.
  mac.machine.load = 100;
  mac.machine.reads = 0;
  await pool.lease(second);

  expect(mac.machine.reads).toBeGreaterThan(1);
  expect(mac.boots.most).toBe(1);
});

it('boots the second lease at once when the Mac calmed down after the first', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { settleMs: 5000, spares: 0, keep: 0, maxLeased: 10 },
  });

  await pool.lease(first);
  mac.machine.reads = 0;
  await pool.lease(second);

  expect(mac.machine.reads).toBe(1);
});

it('boots the spares right after a lease, without waiting for a sweep', async () => {
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: bootedSpares,
  });

  await pool.lease(first);
  await settled(pool);
  await pool.holder('none');

  expect(mac.calls).toContain('boot NEW2');
});

it('tells the Mac about the Server when it only claims a device it already had', async () => {
  const mac = fakeMac([
    { udid: 'FREE', name: poolOne, booted: false, ...template },
  ]);

  let registered = 0;

  await mac.registry.write({
    devices: [{ udid: 'FREE', name: poolOne }],
    leases: [],
  });

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    servers: {
      register: async (): Promise<void> => {
        registered += 1;
      },
      reap: async (): Promise<void> => {},
    },
  });

  expect(await pool.lease(first)).toBe('FREE');
  expect(registered).toBe(1);
});

it('shuts down a device that would not finish booting', async () => {
  const mac = fakeMac();
  const boot = mac.host.boot;

  mac.host.boot = async (udid): Promise<void> => {
    await boot(udid);
    throw new Error('bootstatus timed out');
  };

  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  await expect(pool.lease(first)).rejects.toThrow('bootstatus timed out');
  expect(mac.calls).toContain('shutdown NEW1');
});

it('refuses a lease still waiting for a slot once the Server is closing', async () => {
  const mac = fakeMac([person, { ...person, udid: 'OTHER' }]);

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    settings: { maxLeased: 2, spares: 0, keep: 0 },
  });

  // The first lease goes ahead; the second waits, since this Server now has a device in use at the cap.
  await pool.lease(first);

  const lease = pool.lease(second);

  await pool.close();

  await expect(lease).rejects.toThrow(/closing/u);
});
