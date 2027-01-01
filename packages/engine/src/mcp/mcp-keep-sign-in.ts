import type { KeptToken } from '../plugins';
import type { WriterActorRef } from '../storage';
import type { ManagedMcpServers } from './managed-mcp';
import { writeMcpJob } from './mcp-server-jobs';
import { KeepMcpSignInJob, type McpSignInWrite } from './mcp-sign-ins';

export type KeepingDeps = {
  databaseWriter: WriterActorRef;
  mcpServers: ManagedMcpServers;
};

/*
 * A finished sign-in, pasted or authorized, takes the place of whatever the server had (ADR-0065). One that cannot be
 * kept is handed back to the vendor, and the server is left as it was.
 *
 * The same account connected again keeps its new token and leaves the former grant to run out: a vendor may end every
 * grant this client holds for the account when asked to revoke one, the new one among them.
 */
export async function keepMcpSignIn(
  deps: KeepingDeps,
  write: McpSignInWrite,
  token: KeptToken,
): Promise<void> {
  const { id, serverId } = write.signIn;
  const { mcpServers } = deps;
  const replaced = mcpServers.signInHeld(serverId);

  try {
    await keepTokenAndRow(deps, write, token);
  } catch (cause) {
    await mcpServers.handBack(write.oauthClient ?? null, token);
    throw cause;
  }

  // The server's connections are dropped, so the next call opens one under the token this sign-in holds now.
  mcpServers.forget(serverId);

  if (replaced && replaced.id !== id) await mcpServers.endSignIn(replaced);
}

/*
 * The token is kept before the row that names it, so no Session ever finds a sign-in with nothing to present. When the
 * row cannot be written, the same account gets back the token it held, and a new one leaves nothing on this computer.
 */
async function keepTokenAndRow(
  { databaseWriter, mcpServers }: KeepingDeps,
  write: McpSignInWrite,
  token: KeptToken,
): Promise<void> {
  const { id } = write.signIn;
  const former = await mcpServers.replaceSignInToken(id, token);
  const job = new KeepMcpSignInJob(write);

  try {
    await writeMcpJob(databaseWriter, job);

    if (job.stale)
      throw new Error(
        'The MCP server was changed or removed while it was being connected; connect it again.',
      );
  } catch (cause) {
    job.giveUp();
    await (former && mcpServers.signInHeld(write.signIn.serverId)?.id === id
      ? mcpServers.replaceSignInToken(id, former)
      : mcpServers.endSignIn({ id, client: null }));
    throw cause;
  }
}
