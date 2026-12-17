import {
  AgentAuthSubject,
  AgentAuthenticateInput,
  AgentAuthState,
  AgentAuthenticateOutput,
  AgentAuthTerminalRead,
  AgentAuthTerminalSubscribe,
  AgentAuthTerminalWrite,
  AgentAuthTerminalFrame,
} from '@repo/contracts';
import {
  mergeRouters,
  publicProcedure,
  router,
  routerFactory,
  zTrackedAsyncIterable,
} from '../../rpc';
import type { AgentsRouterDeps } from '../router';
import {
  authentication,
  authenticate,
  cancelAuthentication,
  readAuthTerminal,
  watchAuthTerminal,
  writeAuthTerminal,
} from './auth-connection';

const stateRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    authState: publicProcedure
      .input(AgentAuthSubject)
      .output(AgentAuthState)
      .query(async ({ input }) => (await authentication(deps, input)).state()),
    authenticate: publicProcedure
      .input(AgentAuthenticateInput)
      .output(AgentAuthenticateOutput)
      .mutation(({ input, ctx }) => authenticate(deps, input, ctx.identity)),
    cancelAuthenticate: publicProcedure
      .input(AgentAuthSubject)
      .mutation(({ input }) => cancelAuthentication(deps, input)),
  }),
);

const changesRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    authChanges: publicProcedure
      .input(AgentAuthSubject)
      .subscription(({ input, signal }) => {
        if (!signal) throw new Error('Auth subscription signal is missing');

        return deps.sessionConnections
          .acpResources()
          .authChanges.watch(input, signal);
      }),
  }),
);

const terminalRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    authTerminal: publicProcedure
      .input(AgentAuthTerminalRead)
      .output(AgentAuthTerminalFrame)
      .query(({ input }) => readAuthTerminal(deps, input, input.cursor)),
    authTerminalOutput: publicProcedure
      .input(AgentAuthTerminalSubscribe)
      .output(zTrackedAsyncIterable({ yield: AgentAuthTerminalFrame }))
      .subscription(({ input, signal }) => {
        if (!signal) throw new Error('Terminal subscription signal is missing');

        return watchAuthTerminal(deps, input, signal);
      }),
    authTerminalInput: publicProcedure
      .input(AgentAuthTerminalWrite)
      .mutation(({ input }) => writeAuthTerminal(deps, input, input.input)),
  }),
);

export const createAuthRouter = routerFactory((deps: AgentsRouterDeps) =>
  mergeRouters(stateRouter(deps), changesRouter(deps), terminalRouter(deps)),
);
