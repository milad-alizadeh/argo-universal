import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SimulatorDevice, SimulatorFamily } from '@repo/contracts';
import type { SimulatorHost } from './simulator-ports';

const run = promisify(execFile);

const maxListBytes = 16_777_216;

interface ListedDevice {
  udid: string;
  name: string;
  state: string;
  isAvailable?: boolean;
}

interface DeviceList {
  devices: Record<string, ListedDevice[]>;
}

const familyOf = (name: string): SimulatorFamily | undefined => {
  if (name.startsWith('iPhone')) return 'iphone';

  return name.startsWith('iPad') ? 'ipad' : undefined;
};

const isDeviceList = (value: unknown): value is DeviceList =>
  typeof value === 'object' && value !== null && 'devices' in value;

// The iPhones and iPads of every iOS runtime. Another person's booted device is listed like any other.
export function devicesOf(listing: unknown): SimulatorDevice[] {
  if (!isDeviceList(listing)) return [];

  return Object.entries(listing.devices)
    .filter(([runtime]) => runtime.includes('iOS'))
    .flatMap(([, devices]) => devices)
    .flatMap(({ udid, name, state, isAvailable }) => {
      const family = familyOf(name);

      return family && isAvailable !== false
        ? [{ udid, name, family, booted: state === 'Booted' }]
        : [];
    });
}

// `simctl` says a device that is already booted is "in current state: Booted"; that is the state asked for.
const alreadyBooted = (error: unknown): boolean =>
  error instanceof Error && /current state: Booted/u.test(error.message);

const simctl = (...args: string[]): Promise<{ stdout: string }> =>
  run('xcrun', ['simctl', ...args], { maxBuffer: maxListBytes });

// The Server Device's Xcode `simctl`, touching only the device it is told to.
export const simctlHost: SimulatorHost = {
  list: async () =>
    devicesOf(JSON.parse((await simctl('list', 'devices', '-j')).stdout)),
  boot: async (udid) => {
    await simctl('boot', udid).catch((error: unknown) => {
      if (!alreadyBooted(error)) throw error;
    });
    await simctl('bootstatus', udid);
  },
  shutdown: async (udid) => {
    await simctl('shutdown', udid);
  },
  launchApp: async (udid, bundleId) => {
    await simctl('launch', udid, bundleId);
  },
};
