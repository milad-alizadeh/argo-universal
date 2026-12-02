import type { RunCheckout, Runs } from '../runs';
import { FolderBuildStore } from './build-store';
import { CheckoutAppFinder } from './checkout-apps';
import { inspectorMetroLink, runFileSaver } from './expo-runs';
import { IdbCompanions } from './idb-companion';
import { nativeToolchain } from './native-toolchain';
import { simctlBuildHost, simctlHost } from './simctl-host';
import type { SimulatorsInput } from './simulator-ports';
import { Simulators } from './simulators';

export { createSimulatorRouter } from './router';

export { Simulators } from './simulators';

// What a test substitutes: the devices, their companions and the Checkout's app.
export type SimulatorPorts = Partial<SimulatorsInput>;

// Restarts the Run through the manual-start path when it lives from an older file, which records the person's start of this one.
async function refreshRun(
  runs: Runs,
  checkout: RunCheckout,
  name: string,
): Promise<void> {
  if (await runs.view.isCurrent(checkout, name)) return;

  const result = await runs.restart({ ...checkout, manual: true }, name);

  if (!result.ready)
    throw new Error(`${name} did not restart: ${result.tail.trim()}`);
}

// Another Checkout holds the app while its Metro is ready and lists the app on that device.
async function holdsApp(
  runs: Runs,
  holder: RunCheckout,
  { bundleId, deviceName }: { bundleId: string; deviceName: string },
): Promise<boolean> {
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
}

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
      toolchain: nativeToolchain,
      store: new FolderBuildStore(home),
      metro: inspectorMetroLink,
      runs: {
        start: (checkout, name) =>
          runs.start({ ...checkout, manual: true }, name),
        refresh: (checkout, name) => refreshRun(runs, checkout, name),
      },
      saver: runFileSaver,
      host: simctlBuildHost,
      holds: (holder, request) => holdsApp(runs, holder, request),
    },
    ...ports,
  });
