import { AgentAccountSubject } from '@repo/contracts';
import { publicProcedure, router, routerFactory } from '../../rpc';
import type { AgentsRouterDeps } from '../router';

// Reading the account and signing out are Operations; only following it is a route of its own.
export const createAccountRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    accountChanges: publicProcedure
      .input(AgentAccountSubject)
      .subscription(({ input, signal }) => {
        if (!signal)
          throw new Error('Agent account subscription signal is missing');

        return deps.sessionConnections
          .acpResources()
          .accounts.watch(input.agent, signal);
      }),
  }),
);
