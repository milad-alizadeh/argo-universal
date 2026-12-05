import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { FileServerIndex } from './pool-servers';
import {
  DeviceList,
  type DeviceListing,
  simctl,
  machineLoad,
  simctlWithin,
  userApps,
} from './simctl-host';
import {
  type PoolHost,
  type PoolRegistry,
  SimulatorPool,
} from './simulator-pool';
import {
  emptyRecord,
  type PoolDevice,
  type PoolRecord,
  type SpareState,
  templateOf,
} from './simulator-pool-plan';
import {
  defaultPoolSettings,
  type PoolSettings,
} from './simulator-pool-settings';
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
const poolDevicesOf = (json: string): PoolDevice[] =>
  Object.entries(DeviceList.parse(JSON.parse(json)).devices).flatMap(
    ([runtime, devices]) =>
      devices.flatMap((listed) =>
        listed.isAvailable === false ? [] : [poolDevice(runtime, listed)],
      ),
  );

const ignoreState =
  (...states: string[]) =>
  (error: Error): void => {
    if (
      !states.some((state) => error.message.includes(`current state: ${state}`))
    )
      throw error;
  };

// A device that has not finished booting by then is given up on, so one stuck boot never holds every lease.
const bootTimeoutMs = 300_000;

// The Server Device's `simctl`, as the pool uses it.
const simctlPoolHost: PoolHost = {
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
  // Waits until the device has finished booting, so a boot never overlaps the next one.
  boot: async (udid) => {
    await simctl('boot', udid).catch(ignoreState('Booted', 'Booting'));
    await simctlWithin(bootTimeoutMs, 'bootstatus', udid);
  },
  machine: machineLoad,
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
class FilePoolRegistry implements PoolRegistry {
  private readonly folder: string;

  public constructor(home: string) {
    this.folder = join(home, 'simulator-pool');
  }

  public get path(): string {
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

const whole = (value: string | undefined): number | undefined => {
  const number = Number(value);

  return value !== undefined && Number.isInteger(number) && number >= 0
    ? number
    : undefined;
};

// `ARGO_SIMULATOR_SPARE_STATE` is `booted` or `shutdown`.
const spareStateFrom = (value: string | undefined): SpareState | undefined =>
  value === 'booted' || value === 'shutdown' ? value : undefined;

/*
 * The pool's limits from the environment: `ARGO_SIMULATOR_SPARES` (free devices kept ready; one more is kept in all),
 * `ARGO_SIMULATOR_SPARE_STATE` (`shutdown` by default, or `booted`), `ARGO_SIMULATOR_MAX_LEASED` (leased devices at once) and
 * `ARGO_SIMULATOR_LOAD_LIMIT` (the 1-minute load average above which no spare boots). A value that is not valid is ignored.
 */
export function settingsFrom(
  env: NodeJS.ProcessEnv,
  { isolated }: { isolated: boolean },
): Partial<PoolSettings> {
  const spares = whole(env.ARGO_SIMULATOR_SPARES);

  // A Server of its own, such as a test's, makes no spare unless asked: it would boot beside the Mac's own pool.
  const settings: Partial<PoolSettings> =
    isolated && spares === undefined ? { spares: 0, keep: 0 } : {};

  const spareState = spareStateFrom(env.ARGO_SIMULATOR_SPARE_STATE);
  const maxLeased = whole(env.ARGO_SIMULATOR_MAX_LEASED);
  const loadLimit = whole(env.ARGO_SIMULATOR_LOAD_LIMIT);

  if (spares !== undefined)
    Object.assign(settings, { spares, keep: spares + 1 });

  if (spareState !== undefined) settings.spareState = spareState;

  if (maxLeased !== undefined && maxLeased >= 1) settings.maxLeased = maxLeased;

  if (loadLimit !== undefined) settings.loadLimit = loadLimit;

  return settings;
}

// This Mac's Simulator Pool, swept on a timer.
export function localPool(
  home: string,
  { isolated }: { isolated: boolean },
): Required<Pick<SimulatorsInput, 'pool' | 'sweepMs'>> {
  const registry = new FilePoolRegistry(home);

  const pool = new SimulatorPool({
    host: simctlPoolHost,
    registry,
    settings: settingsFrom(process.env, { isolated }),
    servers: new FileServerIndex(
      join(tmpdir(), 'argo-simulator-pools'),
      registry.path,
    ),
  });

  return { pool, sweepMs: defaultPoolSettings.sweepMs };
}
