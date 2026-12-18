import { AgentTrustFolderInput } from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import { publicProcedure, router, routerFactory } from '../../rpc';
import type { AgentsRouterDeps } from '../router';
import { argoTrustFolder } from './argo-folder';
import { trustCursorFolder } from './cursor-trust';

const runtimeDirectory = (deps: AgentsRouterDeps): string =>
  deps.sessions.getSnapshot().context.runtimeDirectory;

// Only a folder Argo opens Sessions in can be trusted: a Project's, or a Checkout of one.
const folderToTrust = (deps: AgentsRouterDeps, path: string): string => {
  const folder = argoTrustFolder(
    { database: deps.database, runtimeDirectory: runtimeDirectory(deps) },
    path,
  );

  if (folder === undefined)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `${path} is not a Project or Checkout folder`,
    });

  return folder;
};

export const createTrustRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    trustCursorFolder: publicProcedure
      .input(AgentTrustFolderInput)
      .mutation(({ input }) =>
        trustCursorFolder(folderToTrust(deps, input.path)),
      ),
  }),
);
