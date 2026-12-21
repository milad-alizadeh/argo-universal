import { randomUUID } from 'node:crypto';
import type { McpProjectServer, McpServer } from '@repo/contracts/operations';
import {
  isArgoMcpServer,
  productCompatibility,
  productName,
} from '@repo/contracts/product-identity';
import {
  AddMcpServerJob,
  readMcpSignIns,
  ChangeMcpServerJob,
  DisableMcpServerJob,
  EnableMcpServerJob,
  RemoveMcpServerJob,
  requireMcpServer,
  writeMcpJob,
  type McpServerWrite,
} from '../mcp';
import type { OperationImplementations, OperationsDeps } from './operations';

type McpImplementations = Pick<
  OperationImplementations,
  | 'mcp.list'
  | 'mcp.add'
  | 'mcp.update'
  | 'mcp.remove'
  | 'mcp.listForProject'
  | 'mcp.enable'
  | 'mcp.disable'
>;

export function createMcpServerOperations(
  deps: OperationsDeps,
): McpImplementations {
  return { ...serverOperations(deps), ...projectOperations(deps) };
}

type ServerOperations = Pick<
  McpImplementations,
  'mcp.list' | 'mcp.add' | 'mcp.update' | 'mcp.remove'
>;

function serverOperations({
  mcpServers,
  databaseWriter,
  database,
}: OperationsDeps): ServerOperations {
  return {
    'mcp.list': async () => mcpServers.list(),
    'mcp.add': async (definition) => {
      const id = randomUUID();

      await writeMcpJob(
        databaseWriter,
        new AddMcpServerJob(id, checked(definition)),
      );

      return mcpServers.row(id);
    },
    /*
     * A server pointed somewhere else inherits neither Project grant nor Secret (ADR-0065): the sign-ins go with the
     * grants in one transaction, and their Secrets leave the OS secret store with them.
     */
    'mcp.update': async ({ id, ...change }) => {
      const existing = requireMcpServer(database, id);
      const definition = checked({ ...existing, ...change });
      const dropsGrants = reachedElsewhere(existing, definition);
      const dropped = dropsGrants ? readMcpSignIns(database, id) : [];

      await writeMcpJob(
        databaseWriter,
        new ChangeMcpServerJob(id, definition, dropsGrants),
      );

      await mcpServers.secrets.forget(dropped.map(({ id: signIn }) => signIn));
      mcpServers.forget(id);

      return mcpServers.row(id);
    },
    'mcp.remove': async ({ id }) => {
      const dropped = readMcpSignIns(database, id);
      await writeMcpJob(databaseWriter, new RemoveMcpServerJob(id));
      await mcpServers.secrets.forget(dropped.map(({ id: signIn }) => signIn));
      mcpServers.forget(id);

      return {};
    },
  };
}

type ProjectOperations = Pick<
  McpImplementations,
  'mcp.listForProject' | 'mcp.enable' | 'mcp.disable'
>;

function projectOperations({
  mcpServers,
  databaseWriter,
}: OperationsDeps): ProjectOperations {
  return {
    'mcp.listForProject': async ({ projectId }) =>
      mcpServers.listForProject(projectId),
    'mcp.enable': async ({ projectId, serverId, signInId }) => {
      await writeMcpJob(
        databaseWriter,
        new EnableMcpServerJob({ projectId, serverId }, signInId ?? null),
      );

      return requireProjectServer(
        mcpServers.listForProject(projectId),
        serverId,
      );
    },
    'mcp.disable': async ({ projectId, serverId }) => {
      await writeMcpJob(
        databaseWriter,
        new DisableMcpServerJob({ projectId, serverId }),
      );

      return {};
    },
  };
}

/*
 * Argo's own MCP server stays distinct, so no managed entry may take its name (ADR-0065), and an HTTPS server needs
 * an endpoint to broker. A local command is #2620's; its columns are here so that ticket needs no migration.
 */
function checked(definition: McpServerWrite): McpServerWrite {
  if (isArgoMcpServer(definition.name))
    throw new Error(
      `${productName}'s own MCP server is named ${productCompatibility.mcpServer}; choose another name.`,
    );

  if (definition.kind === 'https' && !definition.url)
    throw new Error('An HTTPS MCP server needs its endpoint.');

  if (definition.kind === 'command' && !definition.command)
    throw new Error('A local MCP server needs its command.');

  return definition;
}

// A server the person pointed somewhere else is a different server: it inherits no Project grant (ADR-0065).
const reachedElsewhere = (before: McpServer, after: McpServerWrite): boolean =>
  before.url !== (after.url ?? null) ||
  before.command !== (after.command ?? null) ||
  JSON.stringify(before.args) !== JSON.stringify(after.args ?? []);

function requireProjectServer(
  servers: McpProjectServer[],
  serverId: string,
): McpProjectServer {
  const server = servers.find(({ id }) => id === serverId);

  if (server) return server;
  throw new Error(`No MCP server with id ${serverId}`);
}
