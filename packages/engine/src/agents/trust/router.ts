import { AgentTrustFolderInput } from '@repo/contracts';
import { project, session } from '@repo/db/schema';
import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { publicProcedure, router, routerFactory } from '../../rpc';
import type { AgentsRouterDeps } from '../router';
import { trustCursorFolder } from './cursor-trust';

// Only a folder Argo opens Sessions in can be trusted: a Project's, or a Session's Checkout.
const isArgoFolder = (deps: AgentsRouterDeps, path: string): boolean =>
  deps.database
    .select({ path: project.path })
    .from(project)
    .where(eq(project.path, path))
    .all().length > 0 ||
  deps.database
    .select({ path: session.checkoutPath })
    .from(session)
    .where(eq(session.checkoutPath, path))
    .all().length > 0;

export const createTrustRouter = routerFactory((deps: AgentsRouterDeps) =>
  router({
    trustCursorFolder: publicProcedure
      .input(AgentTrustFolderInput)
      .mutation(({ input }) => {
        if (!isArgoFolder(deps, input.path))
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: `${input.path} is not a Project or Checkout folder`,
          });

        return trustCursorFolder(input.path);
      }),
  }),
);
