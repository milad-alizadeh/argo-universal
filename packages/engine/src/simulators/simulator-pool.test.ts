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

const template = { deviceType: 'iPhone-18-Pro', runtime: 'iOS-27-2' };

interface FakeMac {
  host: PoolHost;
  registry: PoolRegistry;
  calls: string[];
  devices: PoolDevice[];
  record: () => PoolRecord;
}

// A Mac's `simctl` in memory, recording what the pool asked of it.
function fakeMac(devices: PoolDevice[] = []): FakeMac {
  const calls: string[] = [];
  let made = 0;
  let record: PoolRecord = emptyRecord();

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
    boot: async (udid) => {
      calls.push(`boot ${udid}`);
      power(udid, true);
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

  return { host, registry, calls, devices, record: () => record };
}

const first = { projectId: 'p', checkoutPath: '/first' };

const second = { projectId: 'p', checkoutPath: '/second' };

const settled = async (pool: SimulatorPool): Promise<void> => {
  // Settling queues behind the lease; a sweep queues behind that.
  await pool.holder('none');
  await new Promise((resolve) => setTimeout(resolve, 0));
};

it('makes a device for the first lease, then keeps two warm spares', async () => {
  const mac = fakeMac([
    { udid: 'PERSON', name: 'iPhone 18 Pro', booted: true, ...template },
  ]);

  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  expect(await pool.lease(first)).toBe('NEW1');
  await pool.sweep(() => true);

  expect(mac.calls).toEqual([
    'create NEW1',
    'create NEW2',
    'boot NEW2',
    'create NEW3',
    'boot NEW3',
  ]);
  expect(await pool.holder('NEW1')).toEqual(first);
  expect(await pool.holder('PERSON')).toBeUndefined();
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
    'create NEW1',
  ]);
  expect(mac.calls).toContain(`uninstall ${udid}`);
});

it('erases a released device that was shut down', async () => {
  const mac = fakeMac();
  const pool = new SimulatorPool({ host: mac.host, registry: mac.registry });

  await pool.lease(first);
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
  await pool.sweep((checkout) => checkout.checkoutPath === first.checkoutPath);

  expect(await pool.holder('NEW1')).toEqual(first);
  expect(await pool.holder('NEW2')).toBeUndefined();
});

it('shuts the spares down once no lease has been used for a while', async () => {
  let now = 0;
  const mac = fakeMac();

  const pool = new SimulatorPool({
    host: mac.host,
    registry: mac.registry,
    now: (): number => now,
    settings: { idleMs: 1000, coolMs: 2000 },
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
