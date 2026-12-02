import {
  SimulatorFrame,
  SimulatorInputResult,
  SimulatorSelectParams,
  SimulatorSessionParams,
  SimulatorShutdownParams,
  SimulatorStatus,
  SimulatorSwipeParams,
  SimulatorTapParams,
} from '@repo/contracts';
import { z } from 'zod';
import {
  authenticatedAppProcedure,
  router,
  routerFactory,
  zAsyncIterable,
} from '../rpc';
import type { RunCheckout, Runs } from '../runs';
import type { Simulators } from './simulators';

type SimulatorTransport = { runs: Runs; simulators: Simulators };

type Checkouts = (input: { sessionId: string }) => RunCheckout;

const done = z.strictObject({});

// A stream ends with its Connection, or sooner when the App closes it.
const streamSignal = (
  connection: AbortSignal,
  signal?: AbortSignal,
): AbortSignal => (signal ? AbortSignal.any([connection, signal]) : connection);

const streams = (simulators: Simulators, checkoutOf: Checkouts) => ({
  watch: authenticatedAppProcedure
    .input(SimulatorSessionParams)
    .output(zAsyncIterable({ yield: SimulatorStatus }))
    .subscription(({ ctx, input, signal }) =>
      simulators.watch(
        checkoutOf(input),
        streamSignal(ctx.connection.signal, signal),
      ),
    ),
  frames: authenticatedAppProcedure
    .input(SimulatorSessionParams)
    .output(zAsyncIterable({ yield: SimulatorFrame }))
    .subscription(({ ctx, input, signal }) =>
      simulators.frames(
        checkoutOf(input),
        streamSignal(ctx.connection.signal, signal),
      ),
    ),
});

const device = (simulators: Simulators, checkoutOf: Checkouts) => ({
  select: authenticatedAppProcedure
    .input(SimulatorSelectParams)
    .output(done)
    .mutation(async ({ input }) => {
      await simulators.select(checkoutOf(input), input);

      return {};
    }),
  shutdown: authenticatedAppProcedure
    .input(SimulatorShutdownParams)
    .output(done)
    .mutation(async ({ input }) => {
      await simulators.shutdown(checkoutOf(input), input.udid);

      return {};
    }),
});

const control = (simulators: Simulators, checkoutOf: Checkouts) => ({
  takeControl: authenticatedAppProcedure
    .input(SimulatorSessionParams)
    .output(done)
    .mutation(({ input }) => {
      simulators.takeControl(checkoutOf(input));

      return {};
    }),
  handBack: authenticatedAppProcedure
    .input(SimulatorSessionParams)
    .output(done)
    .mutation(({ input }) => {
      simulators.handBack(checkoutOf(input));

      return {};
    }),
  touch: authenticatedAppProcedure
    .input(SimulatorTapParams)
    .output(SimulatorInputResult)
    .mutation(({ input: { x, y, ...session } }) =>
      simulators.tap(checkoutOf(session), { x, y }, 'person'),
    ),
  flick: authenticatedAppProcedure
    .input(SimulatorSwipeParams)
    .output(SimulatorInputResult)
    .mutation(({ input: { sessionId, ...swipe } }) =>
      simulators.swipe(checkoutOf({ sessionId }), swipe, 'person'),
    ),
});

/*
 * What the App does for a person: watch, open, shut down and touch. A touch here is the person's, so it takes input from
 * the Agent; the Agent's own taps are the `simulator.tap` and `simulator.swipe` Operations.
 */
export const createSimulatorRouter = routerFactory(
  ({ runs, simulators }: SimulatorTransport) => {
    const checkoutOf: Checkouts = ({ sessionId }) =>
      runs.sessions.checkout(sessionId);

    return router({
      ...streams(simulators, checkoutOf),
      ...device(simulators, checkoutOf),
      ...control(simulators, checkoutOf),
    });
  },
);
