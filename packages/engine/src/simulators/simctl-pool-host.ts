import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  DeviceList,
  type DeviceListing,
  simctl,
  userApps,
} from './simctl-host';
import {
  type PoolHost,
  type PoolRegistry,
  defaultPoolSettings,
  SimulatorPool,
} from './simulator-pool';
import {
  emptyRecord,
  type PoolDevice,
  type PoolRecord,
  templateOf,
} from './simulator-pool-plan';
import type { SimulatorsInput } from './simulator-ports';

const Runtimes = z.object({
  runtimes: z.array(
    z.object({
      identifier: z.string(),
      version: z.string().optional(),
      isAvailable: z.boolean().optional(),
      supportedDeviceTypes: z
        .array(z.object({ identifier: z.string(), name: z.string() }))
        .optional(),
    }),
  ),
});

type ListedDevice = DeviceListing['devices'][string][number];

function poolDevice(runtime: string, listed: ListedDevice): PoolDevice {
  const used = Date.parse(listed.lastUsedAt ?? '');

  const device: PoolDevice = {
    udid: listed.udid,
    name: listed.name,
    booted: listed.state === 'Booted',
    runtime,
    deviceType: listed.deviceTypeIdentifier ?? '',
  };

  if (Number.isFinite(used)) device.lastUsedAt = used;

  return device;
}

// Every available device of every runtime, with its type, runtime and last use.
export const poolDevicesOf = (json: string): PoolDevice[] =>
  Object.entries(DeviceList.parse(JSON.parse(json)).devices).flatMap(
    ([runtime, devices]) =>
      devices.flatMap((listed) =>
        listed.isAvailable === false ? [] : [poolDevice(runtime, listed)],
      ),
  );

const ignoreState =
  (state: string) =>
  (error: Error): void => {
    if (!error.message.includes(`current state: ${state}`)) throw error;
  };

// The Server Device's `simctl`, as the pool uses it.
export const simctlPoolHost: PoolHost = {
  list: async () =>
    poolDevicesOf((await simctl('list', 'devices', '-j')).stdout),
  template: async () =>
    templateOf(
      Runtimes.parse(
        JSON.parse((await simctl('list', 'runtimes', '-j')).stdout),
      ).runtimes,
    ),
  create: async (name, { deviceType, runtime }) =>
    (await simctl('create', name, deviceType, runtime)).stdout.trim(),
  boot: async (udid) => {
    await simctl('boot', udid).catch(ignoreState('Booted'));
  },
  shutdown: async (udid) => {
    await simctl('shutdown', udid).catch(ignoreState('Shutdown'));
  },
  remove: async (udid) => {
    await simctl('shutdown', udid).catch(ignoreState('Shutdown'));
    // A device already deleted elsewhere is as wanted.
    await simctl('delete', udid).catch((error: Error) => {
      if (!error.message.includes('Invalid device')) throw error;
    });
  },
  clear: async ({ udid, booted }) => {
    if (!booted) {
      await simctl('erase', udid);

      return;
    }

    // A spare the pool booted may still be booting; its apps can be listed once it is up.
    await simctl('bootstatus', udid);

    for (const bundleId of await userApps(udid)) {
      // An app that is not running is already as wanted.
      await simctl('terminate', udid, bundleId).catch(() => void 0);
      await simctl('uninstall', udid, bundleId);
    }
  },
};

const StoredRecord = z.object({
  devices: z.array(z.object({ udid: z.string(), name: z.string() })),
  leases: z.array(
    z.object({
      udid: z.string(),
      checkout: z.object({ projectId: z.string(), checkoutPath: z.string() }),
      leasedAt: z.number(),
      usedAt: z.number(),
    }),
  ),
});

const privateFolder = 0o700;

const privateFile = 0o600;

const missing = (error: NodeJS.ErrnoException): null => {
  if (error.code === 'ENOENT') return null;

  throw error;
};

/*
 * The pool's registry under the Server's home, written whole beside itself and renamed over, so a crash never leaves half of it.
 * A missing file is an empty pool. An unreadable one fails, so the pool never forgets devices it made and leases it gave.
 */
export class FilePoolRegistry implements PoolRegistry {
  private readonly folder: string;

  public constructor(home: string) {
    this.folder = join(home, 'simulator-pool');
  }

  private get path(): string {
    return join(this.folder, 'pool.json');
  }

  public async read(): Promise<PoolRecord> {
    const text = await readFile(this.path, 'utf8').catch(missing);

    return text === null ? emptyRecord() : StoredRecord.parse(JSON.parse(text));
  }

  public async write(record: PoolRecord): Promise<void> {
    await mkdir(this.folder, { recursive: true, mode: privateFolder });

    const staged = `${this.path}.${randomUUID()}.tmp`;

    await writeFile(staged, JSON.stringify(record), { mode: privateFile });
    await rename(staged, this.path);
  }
}

// Free devices kept booted while the pool is in use; `ARGO_SIMULATOR_SPARES` changes it, and one more is kept shut down.
const sparesFrom = (value: string | undefined): number | undefined => {
  const spares = Number(value);

  return value !== undefined && Number.isInteger(spares) && spares >= 0
    ? spares
    : undefined;
};

// This Mac's Simulator Pool, swept on a timer.
export function localPool(
  home: string,
): Required<Pick<SimulatorsInput, 'pool' | 'sweepMs'>> {
  const spares = sparesFrom(process.env.ARGO_SIMULATOR_SPARES);

  const pool = new SimulatorPool({
    host: simctlPoolHost,
    registry: new FilePoolRegistry(home),
    settings: spares === undefined ? {} : { spares, keep: spares + 1 },
  });

  return { pool, sweepMs: defaultPoolSettings.sweepMs };
}
