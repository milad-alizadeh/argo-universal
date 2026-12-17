import {
  OperationExecution,
  OperationRunResponse,
} from '@repo/contracts/operations';
import {
  OperationInputRow,
  OperationRunRequest,
  OperationWaitRequest,
  PluginInstruction,
} from '@repo/contracts/operations/control';
import {
  ForwardedOperation,
  PairedServerEvent,
  PairedServerReply,
  RemoteOutcomeIds,
  RemoteOutcomes,
} from '@repo/contracts/operations/paired-servers';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  authenticatedAppProcedure,
  publicProcedure,
  routerFactory,
  router,
  mergeRouters,
  serverDeviceAppProcedure,
  zAsyncIterable,
} from '../rpc';
import type { OperationInstructions } from './instructions';
import type { Operations } from './operations';
import type { PairedServerRelay } from './paired-servers';
import type { RemoteFollowThroughPorts } from './remote-follow-through';
import type { OperationRunner } from './runner';

type PairedServerRouterInput = {
  relay: PairedServerRelay;
  runner: OperationRunner;
  follow: RemoteFollowThroughPorts;
};

const pairedServerRouter = routerFactory(
  ({ relay, runner, follow }: PairedServerRouterInput) =>
    router({
      pairedRequests: serverDeviceAppProcedure
        .output(zAsyncIterable({ yield: PairedServerEvent }))
        .subscription(({ ctx, signal }) =>
          relay.listen(ctx.connection, signal ?? ctx.connection.signal),
        ),
      pairedReply: serverDeviceAppProcedure
        .input(PairedServerReply)
        .mutation(({ ctx, input }) => relay.reply(ctx.connection, input)),
      runForwarded: authenticatedAppProcedure
        .input(ForwardedOperation)
        .output(z.json())
        .mutation(({ ctx, input }) => {
          if (ctx.identity.serverDevice || ctx.connection.signal.aborted)
            throw new TRPCError({
              code: 'FORBIDDEN',
              message:
                'A forwarded Operation requires a live paired Connection',
            });

          return runner.runForwarded(input, ctx.identity.deviceId);
        }),
      // Destination (ADR-0071): a Paired Device's App takes the outcomes it carried Prompts for.
      remoteOutcomes: authenticatedAppProcedure
        .output(zAsyncIterable({ yield: RemoteOutcomes }))
        .subscription(async function* ({ ctx, signal }) {
          if (ctx.identity.serverDevice)
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Remote outcomes go to a Paired Device',
            });

          for await (const outcomes of follow.offers(
            ctx.identity.deviceId,
            signal ?? ctx.connection.signal,
          ))
            yield { serverId: follow.serverId, outcomes };
        }),
      acknowledgeRemoteOutcomes: authenticatedAppProcedure
        .input(RemoteOutcomeIds)
        .mutation(({ ctx, input }) => {
          if (ctx.identity.serverDevice)
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'Remote outcomes go to a Paired Device',
            });

          return follow.acknowledge(ctx.identity.deviceId, input.ids);
        }),
      // Originating Server: the App on this Server's Device hands over a paired Server's outcomes.
      acceptRemoteOutcomes: serverDeviceAppProcedure
        .input(RemoteOutcomes)
        .mutation(({ input }) => follow.accept(input.serverId, input.outcomes)),
    }),
);

const DiscoveryInput = z
  .strictObject({ filter: z.string().optional() })
  .optional();

const discoveryRouter = routerFactory((engine: Operations) =>
  router({
    list: publicProcedure
      .input(DiscoveryInput)
      .query(({ ctx, input }) => engine.list(ctx.token, input?.filter)),
    inputSchema: publicProcedure
      .input(z.strictObject({ id: z.string().min(1) }))
      .output(z.array(OperationInputRow))
      .query(({ ctx, input }) => engine.inputSchema(ctx.token, input.id)),
  }),
);

const instructionsRouter = routerFactory(
  (instructions: OperationInstructions) =>
    router({
      instructions: publicProcedure
        .output(z.array(PluginInstruction))
        .query(({ ctx }) => instructions.read(ctx.token)),
    }),
);

const executionRouter = routerFactory((engine: Operations) =>
  router({
    run: publicProcedure
      .input(OperationRunRequest)
      .output(OperationRunResponse)
      .mutation(({ ctx, input, signal }) =>
        engine.run(ctx.token, input, signal),
      ),
  }),
);

const waitingRouter = routerFactory((engine: Operations) =>
  router({
    wait: publicProcedure
      .input(OperationWaitRequest)
      .output(OperationExecution)
      .mutation(({ ctx, input, signal }) =>
        engine.wait(input, ctx.token, signal),
      ),
  }),
);

type OperationsRouterInput = {
  operations: Operations;
  runner: OperationRunner;
  relay: PairedServerRelay;
  follow: RemoteFollowThroughPorts;
  instructions: OperationInstructions;
};

export const createOperationsRouter = routerFactory(
  ({
    operations,
    instructions,
    relay,
    runner,
    follow,
  }: OperationsRouterInput) =>
    mergeRouters(
      discoveryRouter(operations),
      instructionsRouter(instructions),
      executionRouter(operations),
      waitingRouter(operations),
      pairedServerRouter({ relay, runner, follow }),
    ),
);
