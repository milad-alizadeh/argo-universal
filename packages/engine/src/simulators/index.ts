import type { Runs } from '../runs';
import { CheckoutAppFinder } from './checkout-apps';
import { IdbCompanions } from './idb-companion';
import type { SimulatorsInput } from './simulator-ports';
import { simctlHost } from './simctl-host';
import { Simulators } from './simulators';

export { createSimulatorRouter } from './router';

export { Simulators } from './simulators';

// What a test substitutes: the devices, their companions and the Checkout's app.
export type SimulatorPorts = Partial<SimulatorsInput>;

// The Simulators of this Server Device, over its own Xcode and Homebrew's idb_companion unless told otherwise.
export const createSimulators = (
  runs: Runs,
  ports: SimulatorPorts = {},
): Simulators =>
  new Simulators({
    host: simctlHost,
    companions: new IdbCompanions(),
    apps: new CheckoutAppFinder(runs),
    ...ports,
  });
