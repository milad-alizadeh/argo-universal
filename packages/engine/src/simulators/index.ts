import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import type { RunCheckout, Runs } from '../runs';
import { defaultRuntimeDirectory } from '../server-runtime';
import { FolderBuildStore } from './build-store';
import { CheckoutAppFinder } from './checkout-apps';
import {
  existingExpoMetro,
  inspectorMetroLink,
  runFileSaver,
} from './expo-runs';
import { IdbCompanions } from './idb-companion';
import { nativeToolchain } from './native-toolchain';
import { browserPath } from './peach/peach-browser';
import { PeachCommand, peachPath } from './peach/peach-command';
import type { Peach } from './peach/peach-ports';
import { simctlBuildHost, simctlHost } from './simctl-host';
import { localPool } from './simctl-pool-host';
import { SimulatorBackends } from './simulator-backends';
import type { SimulatorsInput } from './simulator-ports';

export { openCheckoutSessions, sessionHolderNames } from './holder-names';

export { createSimulatorRouter } from './router';

export { SimulatorBackends } from './simulator-backends';

export { Simulators } from './simulators';

// What a test substitutes: the devices, their companions, the Checkout's app and Peach.
export type SimulatorPorts = Partial<SimulatorsInput> & { peach?: Peach };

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

  if ((await Promise.all(looks)).some(Boolean)) return true;

  const app = await new CheckoutAppFinder(runs).find(holder);

  const expo = app?.targets?.find(
    ({ target }) => target.bundleId === bundleId && target.kind === 'expo',
  )?.target;

  if (!expo) return false;

  const port = await existingExpoMetro(expo.root);

  return (
    port !== undefined &&
    inspectorMetroLink.connected({
      port,
      bundleId,
      deviceName,
      timeoutMs: 0,
    })
  );
}

// The Simulators of this Server Device, over its own Xcode and Homebrew's idb_companion unless told otherwise.
const appleInput = (
  runs: Runs,
  home: string,
  ports: Partial<SimulatorsInput>,
): SimulatorsInput => ({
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
      existing: async (checkout, target) => {
        const running =
          target.run.saved &&
          runs.view.waitForExisting(checkout, target.run.name);

        if (running) {
          const result = await running;

          if (result.ready) return result.port;

          throw new Error(result.tail);
        }

        return target.kind === 'expo'
          ? existingExpoMetro(target.root)
          : undefined;
      },
      checkCurrent: async (checkout, name) => {
        if (!(await runs.view.isCurrent(checkout, name)))
          throw new Error(
            `Restart ${name} from Runs to use the updated build command.`,
          );
      },
    },
    saver: runFileSaver,
    host: simctlBuildHost,
    holds: (holder, request) => holdsApp(runs, holder, request),
  },
  ...ports,
});

const identityLength = 12;

/*
 * The person's own Peach, under an identity of this Server's own, so two Servers on one Mac never drive each other's devices.
 * A Server whose devices are a test's has none.
 */
const peachOf = (home: string, real: boolean): Peach =>
  new PeachCommand(
    home,
    `argo-${createHash('sha256').update(resolve(home)).digest('hex').slice(0, identityLength)}`,
    {
      cli: real ? peachPath : (): undefined => undefined,
      browser: browserPath,
    },
  );

// A Server with its own home, or a test, is not the Mac's own: its pool makes no spares unless asked (ADR-0074).
export const isIsolated = (home: string, env: NodeJS.ProcessEnv): boolean =>
  resolve(home) !== resolve(defaultRuntimeDirectory()) ||
  env.NODE_ENV === 'test' ||
  env.VITEST !== undefined;

/*
 * The Simulator Pool (ADR-0074) is this Mac's own unless a test gives its own devices, so a fake device list never meets a
 * real pool.
 */
export function createSimulators(
  runs: Runs,
  home: string,
  { peach, ...ports }: SimulatorPorts = {},
): SimulatorBackends {
  const pooled = ports.host === undefined && !('pool' in ports);

  return new SimulatorBackends({
    home,
    apple: appleInput(
      runs,
      home,
      pooled
        ? {
            ...localPool(home, { isolated: isIsolated(home, process.env) }),
            ...ports,
          }
        : ports,
    ),
    peach: peach ?? peachOf(home, ports.host === undefined),
  });
}
