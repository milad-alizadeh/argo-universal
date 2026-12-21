import { randomUUID } from 'node:crypto';
import type {
  CommandMcpServer,
  McpProjectServer,
  McpServer,
  McpServerDefinition,
} from '@repo/contracts/operations';
import type { Database } from '@repo/db';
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
  readMcpServers,
  RemoveMcpServerJob,
  requireMcpServer,
  requireMcpSignIn,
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
  | 'mcp.setSecret'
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
  'mcp.list' | 'mcp.add' | 'mcp.update' | 'mcp.remove' | 'mcp.setSecret'
>;

function serverOperations({
  mcpServers,
  databaseWriter,
  database,
}: OperationsDeps): ServerOperations {
  return {
    'mcp.list': () => mcpServers.list(),
    'mcp.add': async (definition) => {
      const id = randomUUID();
      const added = requireServerDefinition(definition);
      requireFreeName(readMcpServers(database), added.name, id);

      await writeMcpJob(databaseWriter, new AddMcpServerJob(id, added));

      return mcpServers.row(id);
    },
    /*
     * A server pointed somewhere else inherits neither Project grant nor Secret (ADR-0065): the sign-ins go with the
     * grants in one transaction, and their Secrets leave the OS secret store with them.
     */
    'mcp.update': async ({ id, ...change }) => {
      const existing = requireMcpServer(database, id);
      const definition = requireServerDefinition({
        ...definitionOf(existing),
        ...change,
      });
      requireFreeName(readMcpServers(database), definition.name, id);

      const replaced = reachedElsewhere(existing, definition);
      const dropped = replaced ? readMcpSignIns(database, id) : [];

      await writeMcpJob(
        databaseWriter,
        new ChangeMcpServerJob(id, definition, replaced),
      );

      await mcpServers.forgetSignIns(dropped.map(({ id: signIn }) => signIn));
      mcpServers.forget(id);

      if (replaced) await mcpServers.forgetSecrets(existing);

      return mcpServers.row(id);
    },
    /*
     * The value behind one of a local command's variable names (ADR-0065). It goes to the OS secret store and never
     * into an answer (ADR-0051), and only a name the server was configured with is accepted: a value kept under a
     * name the command is never given would sit on this computer unread and unaccounted for.
     */
    'mcp.setSecret': async ({ id, name, value }) => {
      const server = requireMcpServer(database, id);
      requireDeclaredName(server, name);
      await mcpServers.setEnvironmentSecret(server, name, value ?? null);
      mcpServers.forget(id);

      return mcpServers.row(id);
    },
    'mcp.remove': async ({ id }) => {
      const existing = requireMcpServer(database, id);
      const dropped = readMcpSignIns(database, id);
      await writeMcpJob(databaseWriter, new RemoveMcpServerJob(id));
      await mcpServers.forgetSignIns(dropped.map(({ id: signIn }) => signIn));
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
  database,
}: OperationsDeps): ProjectOperations {
  return {
    'mcp.listForProject': ({ projectId }) =>
      mcpServers.listForProject(projectId),
    /*
     * The server and, when one is named, the sign-in are confirmed as this server's before the write, so a Project
     * is told which it named wrongly rather than handed SQLite's foreign key (as `mcp.selectSignIn` already does).
     */
    'mcp.enable': async ({ projectId, serverId, signInId }) => {
      const server = requireMcpServer(database, serverId);

      if (signInId) requireMcpSignIn(database, serverId, signInId);
      else requireNothingToSelect(database, server);
      await writeMcpJob(
        databaseWriter,
        new EnableMcpServerJob({ projectId, serverId }, signInId ?? null),
      );

      return requireProjectServer(
        await mcpServers.listForProject(projectId),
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
 * The variable names are part of what the person approved for a local command (ADR-0065), so a Secret is kept under
 * one of them or not at all. An HTTPS server declares none, which is why naming one for it is refused here too.
 */
function requireDeclaredName(
  server: McpServer,
  name: string,
): asserts server is CommandMcpServer {
  if (server.kind === 'command' && server.env.includes(name)) return;

  throw new Error(
    `MCP server ${server.name} is not configured with an environment variable named ${name}.`,
  );
}

/*
 * A Project enables an unauthenticated server with no sign-in at all, and keeps working that way however many
 * sign-ins the server gains afterwards (ADR-0065). What it may not do is enable a server that already has sign-ins
 * without naming one: Argo never falls back to an identity nobody chose, so the row would promise the Agent a
 * server whose every call Argo would then refuse.
 */
function requireNothingToSelect(database: Database, server: McpServer): void {
  if (readMcpSignIns(database, server.id).length === 0) return;

  throw new Error(
    `MCP server ${server.name} has sign-ins; name the one this Project uses when you enable it.`,
  );
}

/*
 * The one place a definition the person typed becomes a server of one kind, so everything downstream is handed a
 * server whose kind already says which fields it has. Argo's own MCP server stays distinct, so no managed entry may
 * take its name (ADR-0065), an HTTPS server needs an endpoint to broker, and a local command needs the command to
 * run; each refusal is in the person's words rather than a schema's.
 */
function requireServerDefinition(
  definition: McpServerDefinition,
): McpServerWrite {
  const { name, kind } = definition;

  if (isArgoMcpServer(name))
    throw new Error(
      `${productName}'s own MCP server is named ${productCompatibility.mcpServer}; choose another name.`,
    );

  if (kind === 'https')
    return { name, kind, url: httpsEndpoint(definition.url) };

  if (!definition.command)
    throw new Error('A local MCP server needs its command.');

  return {
    name,
    kind,
    command: definition.command,
    args: definition.args ?? [],
    env: definition.env ?? [],
  };
}

// A server read back, as a definition a change is laid over.
const definitionOf = (server: McpServer): McpServerDefinition =>
  server.kind === 'https'
    ? { name: server.name, kind: server.kind, url: server.url }
    : {
        name: server.name,
        kind: server.kind,
        command: server.command,
        args: server.args,
        env: server.env,
      };

/*
 * ADR-0065 keeps a remote server's Secrets on the Server, so Argo brokers over HTTPS only: a plain `http://`
 * endpoint would carry the vendor's own credential, and every call Argo makes for a Session, in clear.
 */
function httpsEndpoint(url: string | null | undefined): string {
  if (!url) throw new Error('An HTTPS MCP server needs its endpoint.');

  if (endpointProtocol(url) !== 'https:')
    throw new Error(
      `${productName} brokers an MCP endpoint over HTTPS only; ${url} is not.`,
    );

  return url;
}

function endpointProtocol(url: string): string | undefined {
  try {
    return new URL(url).protocol;
  } catch {
    return undefined;
  }
}

// A name is what the Agent sees, so two managed servers cannot share one; the person is told which, not SQLite.
function requireFreeName(servers: McpServer[], name: string, id: string): void {
  if (servers.some((server) => server.name === name && server.id !== id))
    throw new Error(`An MCP server named ${name} exists; choose another name.`);
}

/*
 * A server the person pointed somewhere else is a different server: it inherits neither a Project grant nor a
 * Secret, so every Project must approve the new endpoint or command for itself (ADR-0065). The variable names are
 * part of what a local command's approval shows, so changing them is the same kind of change, and so is changing
 * which kind of server this is at all.
 */
const reachedElsewhere = (
  before: McpServer,
  after: McpServerWrite,
): boolean => destinationOf(before) !== destinationOf(after);

// Everything about a server but its name: where it is, and what the person approved to reach it there.
const destinationOf = (server: McpServerWrite): string =>
  server.kind === 'https'
    ? JSON.stringify(['https', server.url])
    : JSON.stringify([
        'command',
        server.command,
        server.args,
        server.env,
      ]);

function requireProjectServer(
  servers: McpProjectServer[],
  serverId: string,
): McpProjectServer {
  const server = servers.find(({ id }) => id === serverId);

  if (server) return server;
  throw new Error(`No MCP server with id ${serverId}`);
}
