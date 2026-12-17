import { AgentTrustFolderInput } from '@repo/contracts';
import { publicProcedure, router, routerFactory } from '../../rpc';
import type { AgentsRouterDeps } from '../router';
import { trustCursorFolder } from './cursor-trust';

export const createTrustRouter = routerFactory((_deps: AgentsRouterDeps) =>
  router({
    trustFolder: publicProcedure
      .input(AgentTrustFolderInput)
      .mutation(({ input }) => trustCursorFolder(input.path)),
  }),
);
