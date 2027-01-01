import {
  SimulatorFrame,
  SimulatorSessionParams,
  SimulatorSkin,
  SimulatorSkinParams,
  SimulatorStatus,
} from '@repo/contracts';
import {
  authenticatedAppProcedure,
  router,
  routerFactory,
  zAsyncIterable,
} from '../rpc';
import type { Runs } from '../runs';
import type { SimulatorBackends } from './simulator-backends';
import { resolveSkin } from './skin';
import { skinHost } from './skin-host';

type SimulatorTransport = { runs: Runs; simulators: SimulatorBackends };

// A stream ends with its Connection, or sooner when the App closes it.
const streamSignal = (
  connection: AbortSignal,
  signal?: AbortSignal,
): AbortSignal => (signal ? AbortSignal.any([connection, signal]) : connection);

/*
 * The two streams the App watches: the Simulator's status and the open device's video. Everything the App does is an
 * Operation, where a tap from the App is a person's and takes input from the Agent.
 */
export const createSimulatorRouter = routerFactory(
  ({ runs, simulators }: SimulatorTransport) =>
    router({
      watch: authenticatedAppProcedure
        .input(SimulatorSessionParams)
        .output(zAsyncIterable({ yield: SimulatorStatus }))
        .subscription(({ ctx, input, signal }) =>
          simulators.watch(
            runs.sessions.checkout(input.sessionId),
            streamSignal(ctx.connection.signal, signal),
          ),
        ),
      frames: authenticatedAppProcedure
        .input(SimulatorSessionParams)
        .output(zAsyncIterable({ yield: SimulatorFrame }))
        .subscription(({ ctx, input, signal }) =>
          simulators.frames(
            runs.sessions.checkout(input.sessionId),
            streamSignal(ctx.connection.signal, signal),
          ),
        ),
      // The device's chrome from the local Xcode. A device without one, or any failure, draws the plain frame.
      skin: authenticatedAppProcedure
        .input(SimulatorSkinParams)
        .output(SimulatorSkin.nullable())
        .query(({ input }) =>
          resolveSkin(skinHost, input.udid).catch(() => null),
        ),
    }),
);
