import { randomUUID } from 'node:crypto';
import {
  DisconnectMcpSignInJob,
  keepMcpSignIn,
  requireMcpServer,
  requireMcpSignIn,
  writeMcpJob,
} from '../mcp';
import type { OperationImplementations, OperationsDeps } from './operations';

type McpSignInImplementations = Pick<
  OperationImplementations,
  'mcp.addSignIn' | 'mcp.disconnectSignIn'
>;

export function createMcpSignInOperations({
  mcpServers,
  databaseWriter,
  database,
}: OperationsDeps): McpSignInImplementations {
  return {
    /*
     * The token goes to the OS secret store, never a column and never an answer (ADR-0051). It is a new sign-in
     * whoever it belongs to, since a pasted token proves no identity, and it ends the one the server had: a server is
     * one account on this Server (ADR-0065).
     */
    'mcp.addSignIn': async ({ serverId, label, token }) => {
      const server = requireMcpServer(database, serverId);

      await keepMcpSignIn(
        { databaseWriter, mcpServers },
        {
          signIn: {
            id: randomUUID(),
            serverId,
            label,
            kind: 'token',
            identity: null,
            accountName: null,
          },
          madeFor: server.kind === 'https' ? server.url : null,
        },
        { access: token },
      );

      return mcpServers.signIn(serverId);
    },
    /*
     * The write comes first and is what blocks the next call, so a secret store that will not answer cannot leave the
     * account in use. Then every connection opened under it is dropped, its token leaves this computer, and the
     * vendor is asked to revoke it. The sign-in stays, disconnected, so connecting the same account restores it.
     */
    'mcp.disconnectSignIn': async ({ serverId, signInId }) => {
      requireMcpSignIn(database, serverId, signInId);
      const held = mcpServers.signInHeld(serverId);

      await writeMcpJob(
        databaseWriter,
        new DisconnectMcpSignInJob(signInId, Date.now()),
      );

      mcpServers.forget(serverId);

      const revocation = held
        ? await mcpServers.endSignIn(held)
        : 'unsupported';

      return {
        serverId,
        signIn: await mcpServers.signIn(serverId),
        revocation,
      };
    },
  };
}
