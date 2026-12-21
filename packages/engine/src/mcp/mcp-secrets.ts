import { coreSecretService, type SecretStore } from '../plugins';

/*
 * Where a managed MCP server's Secrets live: Core's own namespace in the OS secret store, keyed by the sign-in's id
 * (ADR-0051). Nothing reads a value back to an App or an Agent; the Server presents it on the call it makes itself.
 */
export const mcpSecretService = coreSecretService('mcp-servers');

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
  // A sign-in that goes, or a server pointed somewhere else, takes its Secrets with it (ADR-0065).
  public async forget(signInIds: readonly string[]): Promise<void> {
    for (const signInId of signInIds)
      await this.store.delete(mcpSecretService, signInId);
  }
}
