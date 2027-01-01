import type { CommandMcpServer, McpServer } from '@repo/contracts/operations';
import { coreSecretService, type SecretStore } from '../plugins';

/*
 * Where a managed MCP server's Secrets live: Core's own namespace in the OS secret store (ADR-0051). Nothing reads a
 * value back to an App or an Agent; the Server presents it on the call, or hands it to the process, itself.
 */
export const mcpSecretService = coreSecretService('mcp-servers');

/*
 * Two kinds of Secret share that namespace, and cannot collide: a sign-in's token is kept under the sign-in's own id,
 * and the value behind one of a local command's environment variable names under `<serverId>/<name>`.
 */
const environmentAccount = (serverId: string, name: string): string =>
  `${serverId}/${name}`;

export class McpSecrets {
  public constructor(private readonly store: SecretStore) {}
  public keep(signInId: string, token: string): Promise<void> {
    return this.store.set(mcpSecretService, signInId, token);
  }
  public read(signInId: string): Promise<string | null> {
    return this.store.get(mcpSecretService, signInId);
  }
  // Whether a sign-in still has a token kept for it, which is what a disconnected sign-in no longer has (#2621).
  public async kept(signInId: string): Promise<boolean> {
    return (await this.store.get(mcpSecretService, signInId)) !== null;
  }
  /*
   * The value behind one of a local command's variable names, which only this Server ever reads: it is handed to the
   * process and never answered back (ADR-0051). Clearing it leaves no empty value behind, so the command runs as one
   * that was never given it.
   */
  public keepEnvironment(
    server: Pick<McpServer, 'id'>,
    name: string,
    value: string | null,
  ): Promise<void> {
    const account = environmentAccount(server.id, name);

    return value === null
      ? this.store.delete(mcpSecretService, account)
      : this.store.set(mcpSecretService, account, value);
  }
  // A sign-in that goes, or a server pointed somewhere else, takes its Secrets with it (ADR-0065).
  public async forget(signInIds: readonly string[]): Promise<void> {
    for (const signInId of signInIds)
      await this.store.delete(mcpSecretService, signInId);
  }
  /*
   * What a local MCP command is given for the variable names it was approved with. A name with no Secret is left out
   * rather than given an empty value, so a command that needs no credentials runs with none (ADR-0065).
   */
  public async readEnvironment(
    server: Pick<CommandMcpServer, 'id' | 'env'>,
  ): Promise<{ name: string; value: string }[]> {
    const read = server.env.map(async (name) => ({
      name,
      value: await this.store.get(
        mcpSecretService,
        environmentAccount(server.id, name),
      ),
    }));

    return (await Promise.all(read)).flatMap(({ name, value }) =>
      value === null ? [] : [{ name, value }],
    );
  }
  // A server pointed at another command inherits no Secret (ADR-0065): the values it was approved with go with it.
  public async forgetEnvironment(
    server: Pick<CommandMcpServer, 'id' | 'env'>,
  ): Promise<void> {
    for (const name of server.env)
      await this.store.delete(
        mcpSecretService,
        environmentAccount(server.id, name),
      );
  }
}
