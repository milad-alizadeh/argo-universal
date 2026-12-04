import { UsageLimitsSubject, AgentUsageLimits } from '@repo/contracts';
import {
  mergeRouters,
  publicProcedure,
  router,
  routerFactory,
} from '../../rpc';
import type { AgentsRouterDeps } from '../router';
import { readAgentServers } from '../servers/agent-servers-sql';
import { accountUsageOf } from '../vendor';
import type { UsageLimits } from './usage-limits';

const usageLimitsOf = (
  deps: AgentsRouterDeps,
): Pick<UsageLimits, 'read' | 'watch'> =>
  deps.sessionConnections.acpResources().usageLimits;

const readRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    usageLimits: publicProcedure
      .input(UsageLimitsSubject)
      .output(AgentUsageLimits)
      .query(({ input }) => usageLimitsOf(deps).read(input)),
  }),
);

// Starts one Agent's on-demand read and answers at once; the fresh reading arrives through `usageLimitsChanges`.
const refreshRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    refreshUsageLimits: publicProcedure
      .input(UsageLimitsSubject)
      .mutation(({ input }): void => {
        const server = readAgentServers(deps.database).find(
          ({ id }) => id === input.agent,
        );

        if (!server) return;

        if (!accountUsageOf({ registryId: server.id, env: server.env })) return;

        void deps.sessionConnections.acpResources().accountUsage.refreshNow({
          agent: server.id,
          launch: (signal) =>
            deps.installedAgents.accountLaunch(server, signal),
        });
      }),
  }),
);

const changesRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    usageLimitsChanges: publicProcedure
      .input(UsageLimitsSubject)
      .subscription(({ input, signal }) => {
        if (!signal)
          throw new Error('Usage limits subscription signal is missing');

        return usageLimitsOf(deps).watch(input, signal);
      }),
  }),
);

export const createUsageLimitsRouter = routerFactory((deps: AgentsRouterDeps) =>
  mergeRouters(readRouter(deps), refreshRouter(deps), changesRouter(deps)),
);
