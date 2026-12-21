import type { McpServer } from '@repo/contracts/operations';
import type { SecretStore } from '../plugins/services/secret-store';

// Where the values behind a managed MCP server's environment variable names are kept (ADR-0051's `argo.core.<feature>`).
export const mcpSecretService = 'argo.core.mcp-servers';

const secretAccount = (serverId: string, name: string): string =>
  `${serverId}/${name}`;

/*
 * What a local MCP command is given for the variable names it was approved with. A name with no Secret is left out
 * rather than given an empty value, so a command that needs no credentials runs with no MCP sign-in (ADR-0065).
 */
export async function readMcpEnvironment(
  secrets: SecretStore,
  server: Pick<McpServer, 'id' | 'env'>,
): Promise<{ name: string; value: string }[]> {
  const read = server.env.map(async (name) => ({
    name,
    value: await secrets.get(mcpSecretService, secretAccount(server.id, name)),
  }));

  return (await Promise.all(read)).flatMap(({ name, value }) =>
    value === null ? [] : [{ name, value }],
  );
}

// A server pointed at another command inherits no Secret (ADR-0065): the values it was approved with go with it.
export async function forgetMcpEnvironment(
  secrets: SecretStore,
  server: Pick<McpServer, 'id' | 'env'>,
): Promise<void> {
  await Promise.all(
    server.env.map((name) =>
      secrets.delete(mcpSecretService, secretAccount(server.id, name)),
    ),
  );
}
