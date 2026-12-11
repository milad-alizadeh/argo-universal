import {
  ConversationDiagnostics,
  ConversationDeviceReport,
  ConversationDeviceRequest,
  ConversationStatus,
  ConversationUpdate,
} from '@repo/contracts';
import {
  authenticatedAppProcedure,
  publicProcedure,
  router,
  routerFactory,
  zAsyncIterable,
} from '../rpc';
import type { ConversationsPort } from './conversations';

export interface ConversationRouterDeps {
  conversation: Pick<
    ConversationsPort,
    'watch' | 'updates' | 'devices' | 'diagnostics'
  >;
}

// The App's stream of the Conversation's standing, which its Composer draws; the Operations start and end the call.
export const createConversationRouter = routerFactory(
  (deps: ConversationRouterDeps) =>
    router({
      diagnostics: authenticatedAppProcedure
        .input(ConversationDiagnostics)
        .mutation(({ ctx, input }) =>
          deps.conversation.diagnostics(input, ctx.connection.signal),
        ),
      watch: publicProcedure
        .output(zAsyncIterable({ yield: ConversationStatus }))
        .subscription(({ ctx, signal }) =>
          deps.conversation.watch(
            signal ?? ctx.connection.signal,
            ctx.connection,
          ),
        ),
      updates: publicProcedure
        .output(zAsyncIterable({ yield: ConversationUpdate }))
        .subscription(({ ctx, signal }) =>
          deps.conversation.updates(
            signal ?? ctx.connection.signal,
            ctx.connection,
          ),
        ),
      // App plumbing: the App reports its microphones and speakers and hears which to use; it subscribes again when they change.
      devices: publicProcedure
        .input(ConversationDeviceReport)
        .output(zAsyncIterable({ yield: ConversationDeviceRequest }))
        .subscription(({ ctx, input }) =>
          deps.conversation.devices.listen(input, ctx.connection.signal),
        ),
    }),
);
