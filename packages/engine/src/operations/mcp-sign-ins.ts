import { randomUUID } from 'node:crypto';
import type { McpSignIn } from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import {
  AddMcpSignInJob,
  EnableMcpServerJob,
  requireLabelledMcpSignIn,
  requireMcpServer,
  requireMcpSignIn,
  writeMcpJob,
} from '../mcp';
import type { OperationImplementations, OperationsDeps } from './operations';

type McpSignInImplementations = Pick<
  OperationImplementations,
  'mcp.addSignIn' | 'mcp.selectSignIn'
>;

export function createMcpSignInOperations({
  mcpServers,
  databaseWriter,
  database,
}: OperationsDeps): McpSignInImplementations {
  return {
    /*
     * The token goes to the OS secret store, never a column and never an answer (ADR-0051), and the sign-in starts
     * with no Project: a Project selects it explicitly (ADR-0065).
     */
    'mcp.addSignIn': async ({ serverId, label, token }) => {
      const id = randomUUID();
      requireMcpServer(database, serverId);
      await mcpServers.secrets.keep(id, token);
      await writeMcpJob(
        databaseWriter,
        new AddMcpSignInJob({ id, serverId, label }),
      );

      return requireMcpSignIn(database, serverId, id);
    },
    'mcp.selectSignIn': async ({ projectId, serverId, ...named }) => {
      const signIn = chosen(database, serverId, named);

      await writeMcpJob(
        databaseWriter,
        new EnableMcpServerJob({ projectId, serverId }, signIn.id),
      );

      mcpServers.forget(serverId);

      return {
        projectId,
        serverId,
        signInId: signIn.id,
        signInLabel: signIn.label,
      };
    },
  };
}

type NamedSignIn = { signInId?: string; label?: string };

function chosen(
  database: Database,
  serverId: string,
  { signInId, label }: NamedSignIn,
): McpSignIn {
  if (signInId !== undefined && label !== undefined)
    throw new Error('Name the sign-in by its id or by its label, not both.');

  if (signInId !== undefined)
    return requireMcpSignIn(database, serverId, signInId);

  if (label !== undefined)
    return requireLabelledMcpSignIn(database, serverId, label);

  throw new Error('Name the sign-in to select, by its id or by its label.');
}
