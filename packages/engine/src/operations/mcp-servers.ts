import { randomUUID } from 'node:crypto';
import type { McpProjectServer, McpServer } from '@repo/contracts/operations';
import {
  isArgoMcpServer,
  productCompatibility,
  productName,
} from '@repo/contracts/product-identity';
import {
  AddMcpServerJob,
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
    'mcp.update': async ({ id, ...change }) => {
      const existing = requireMcpServer(database, id);
      const definition = checked({ ...existing, ...change });
      const replaced = reachedElsewhere(existing, definition);

      await writeMcpJob(
        databaseWriter,
        new ChangeMcpServerJob(id, definition, replaced),
      );
      mcpServers.forget(id);

      if (replaced) await mcpServers.forgetSecrets(existing);

      return mcpServers.row(id);
    },
    'mcp.remove': async ({ id }) => {
      const existing = requireMcpServer(database, id);
      await writeMcpJob(databaseWriter, new RemoveMcpServerJob(id));
      mcpServers.forget(id);
      await mcpServers.forgetSecrets(existing);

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

/*
 * A server the person pointed somewhere else is a different server: it inherits neither a Project grant nor a
 * Secret, so every Project must approve the new endpoint or command for itself (ADR-0065). The variable names are
 * part of what a local command's approval shows, so changing them is the same kind of change.
 */
const reachedElsewhere = (before: McpServer, after: McpServerWrite): boolean =>
  before.url !== (after.url ?? null) ||
  before.command !== (after.command ?? null) ||
  JSON.stringify(before.args) !== JSON.stringify(after.args ?? []) ||
  JSON.stringify(before.env) !== JSON.stringify(after.env ?? []);

function requireProjectServer(
  servers: McpProjectServer[],
  serverId: string,
): McpProjectServer {
  const server = servers.find(({ id }) => id === serverId);

  if (server) return server;
  throw new Error(`No MCP server with id ${serverId}`);
}
