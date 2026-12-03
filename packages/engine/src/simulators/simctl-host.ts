import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SimulatorDevice, SimulatorFamily } from '@repo/contracts';
import { z } from 'zod';
import type { BuildHost } from './play-ports';
import type { SimulatorHost } from './simulator-ports';

const run = promisify(execFile);

const maxListBytes = 16_777_216;

// `simctl list devicetypes devices -j`: model names and devices by runtime.
const DeviceList = z.object({
  devicetypes: z
    .array(z.object({ identifier: z.string(), name: z.string().min(1) }))
    .optional(),
  devices: z.record(
    z.string(),
    z.array(
      z.object({
        udid: z.string(),
        name: z.string(),
        state: z.string(),
        isAvailable: z.boolean().optional(),
        deviceTypeIdentifier: z.string().optional(),
      }),
    ),
  ),
});

export type DeviceListing = z.output<typeof DeviceList>;

// A device is an iPhone or iPad by its type, as a person may have renamed it; the name is the fallback.
const familyOf = (
  type: string | undefined,
  name: string,
): SimulatorFamily | undefined => {
  const label = type?.split('.').at(-1) ?? name;

  if (label.startsWith('iPhone')) return 'iphone';

  return label.startsWith('iPad') ? 'ipad' : undefined;
};

const iosRelease = /\.iOS-(\d+(?:-\d+){0,2})(?:-|$)/u;

// The iPhones and iPads of every iOS runtime. Another person's booted device is listed like any other.
export function devicesOf(listing: DeviceListing): SimulatorDevice[] {
  const modelNames = new Map(
    listing.devicetypes?.map(({ identifier, name }) => [identifier, name]),
  );

  return Object.entries(listing.devices).flatMap(([runtime, devices]) => {
    const version = iosRelease.exec(runtime)?.[1];

    return version
      ? devicesOfRuntime(devices, version.replaceAll('-', '.'), modelNames)
      : [];
  });
}

function devicesOfRuntime(
  devices: DeviceListing['devices'][string],
  iosVersion: string,
  modelNames: ReadonlyMap<string, string>,
): SimulatorDevice[] {
  return devices.flatMap(
    ({ udid, name, state, isAvailable, deviceTypeIdentifier }) => {
      const family = familyOf(deviceTypeIdentifier, name);

      const modelName = deviceTypeIdentifier
        ? modelNames.get(deviceTypeIdentifier)
        : undefined;

      return family && isAvailable !== false
        ? [
            {
              udid,
              name,
              ...(modelName ? { modelName } : {}),
              family,
              booted: state === 'Booted',
              iosVersion,
            },
          ]
        : [];
    },
  );
}

// `simctl` says a device already in the state asked for is "in current state: Booted" or "Shutdown"; that is the state wanted.
const alreadyIn = (state: 'Booted' | 'Shutdown', error: Error): boolean =>
  error.message.includes(`current state: ${state}`);

const simctl = (...args: string[]): Promise<{ stdout: string }> =>
  run('xcrun', ['simctl', ...args], { maxBuffer: maxListBytes });

// The Server Device's Xcode `simctl`, touching only the device it is told to.
export const simctlHost: SimulatorHost = {
  list: async () =>
    devicesOf(
      DeviceList.parse(
        JSON.parse(
          (await simctl('list', 'devicetypes', 'devices', '-j')).stdout,
        ),
      ),
    ),
  boot: async (udid) => {
    await simctl('boot', udid).catch((error: Error) => {
      if (!alreadyIn('Booted', error)) throw error;
    });
    await simctl('bootstatus', udid);
  },
  shutdown: async (udid) => {
    await simctl('shutdown', udid).catch((error: Error) => {
      if (!alreadyIn('Shutdown', error)) throw error;
    });
  },
  launchApp: async (udid, bundleId) => {
    await simctl('launch', udid, bundleId).catch(async (cause: Error) => {
      const installed = await appContainer(udid, bundleId).catch(() => null);

      throw new Error(
        installed
          ? 'The app could not open on this device.'
          : 'The app is not installed on this device. Choose another device or install the app.',
        { cause },
      );
    });
  },
};

// Where an app lives on a device, which `simctl` only knows once the app is installed.
export const appContainer = async (
  udid: string,
  bundleId: string,
): Promise<string> =>
  (await simctl('get_app_container', udid, bundleId, 'app')).stdout.trim();

const highestPort = 65_535;

// Where a bare React Native app loads its JavaScript from: a Metro on the Server Device, on a port that is a port.
export const metroLocation = (port: number): string => {
  if (!Number.isInteger(port) || port < 1 || port > highestPort)
    throw new Error(`${port} is not a Metro port.`);

  return `localhost:${port}`;
};

// Installing, finding and opening apps on the one device named, as `simctl` does it.
export const simctlBuildHost: BuildHost = {
  hasApp: (udid, bundleId) =>
    appContainer(udid, bundleId).then(
      () => true,
      () => false,
    ),
  installApp: async (udid, appPath) => {
    await simctl('install', udid, appPath);
  },
  terminateApp: async (udid, bundleId) => {
    // An app that is not running is already as wanted.
    await simctl('terminate', udid, bundleId).catch(() => void 0);
  },
  openUrl: async (udid, url) => {
    await simctl('openurl', udid, url);
  },
  launchOnMetro: async (udid, bundleId, port) => {
    // The launch argument is read as a user default for this launch only: React Native's bundle URL provider loads from it.
    await simctl(
      'launch',
      udid,
      bundleId,
      '-RCT_jsLocation',
      metroLocation(port),
    );
  },
};
