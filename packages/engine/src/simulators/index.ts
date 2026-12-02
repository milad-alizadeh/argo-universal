import type { Runs } from '../runs';
import { FolderBuildStore } from './build-store';
import { CheckoutAppFinder } from './checkout-apps';
import { inspectorMetroLink, runFileSaver } from './expo-runs';
import { expoToolchain } from './expo-toolchain';
import { IdbCompanions } from './idb-companion';
import { simctlBuildHost, simctlHost } from './simctl-host';
import type { SimulatorsInput } from './simulator-ports';
import { Simulators } from './simulators';

export { createSimulatorRouter } from './router';

export { Simulators } from './simulators';

// What a test substitutes: the devices, their companions and the Checkout's app.
export type SimulatorPorts = Partial<SimulatorsInput>;

// The Simulators of this Server Device, over its own Xcode and Homebrew's idb_companion unless told otherwise.
export const createSimulators = (
  runs: Runs,
  home: string,
  ports: SimulatorPorts = {},
): Simulators =>
  new Simulators({
    host: simctlHost,
    companions: new IdbCompanions(),
    apps: new CheckoutAppFinder(runs),
    play: {
      toolchain: expoToolchain,
      store: new FolderBuildStore(home),
      metro: inspectorMetroLink,
      runs: {
        start: (checkout, name) =>
          runs.start({ ...checkout, manual: true }, name),
        refresh: async (checkout, name) => {
          if (await runs.isCurrent(checkout, name)) return;

          const result = await runs.restart(
            { ...checkout, manual: true },
            name,
          );

          if (!result.ready)
            throw new Error(
              `${name} did not restart: ${result.tail.trim().split('\n').at(-1) ?? ''}`,
            );
        },
      },
      saver: runFileSaver,
      host: simctlBuildHost,
      // Another Checkout holds the app while its Metro is ready and lists it on that device.
      holds: async (holder, { bundleId, deviceName }) => {
        const { configurations } = await runs.view
          .status(holder)
          .catch(() => ({ configurations: [] }));

        const looks = configurations.flatMap(({ status, port }) =>
          status === 'ready' && port !== null
            ? [
                inspectorMetroLink.connected({
                  port,
                  bundleId,
                  deviceName,
                  timeoutMs: 0,
                }),
              ]
            : [],
        );

        return (await Promise.all(looks)).some(Boolean);
      },
    },
    ...ports,
  });
