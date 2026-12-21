import { join } from 'node:path';
import {
  mcpBrokerCommand,
  type McpBrokerCall,
  type McpBrokerResult,
  type McpBrokerTools,
} from '@repo/contracts/mcp/broker';
import type {
  McpProjectServer,
  McpServerProject,
  McpServerRow,
  McpServerSignIns,
} from '@repo/contracts/operations';
import { productCompatibility } from '@repo/contracts/product-identity';
import type { Database } from '@repo/db';
import type { Refreshed } from '../plugins';
import {
  openMcpEndpoint,
  type McpEndpoint,
  type McpNetwork,
} from './mcp-client';
import { refreshAccess } from './mcp-oauth';
import { readSignInOAuthClient } from './mcp-oauth-store';
import type { McpSecrets } from './mcp-secrets';
import { readMcpSignIns } from './mcp-sign-ins';
import {
  hasEnabledMcpServer,
  readEnabledMcpServers,
  readGrantedMcpServer,
  readMcpServers,
  readMcpServerProjects,
  readProjectMcpServers,
  requireMcpServer,
  withProjects,
  type EnabledMcpServer,
  type McpReads,
} from './mcp-store';
import { McpTokens } from './mcp-tokens';

// Who is asking: the Session whose token the broker presented, and so which Project's grants apply.
export type McpCaller = { sessionId: string; projectId: string };

/*
 * What the ACP resources hand over for one Session's opening. `environment` is the same grant the Argo MCP server
 * is given, so each broker proves its own Session; `takesMcpServers` is false for an Agent whose adapter drops the
 * list altogether, which is then reported rather than given servers it cannot start.
 */
export type ManagedMcpRequest = {
  sessionId: string;
  projectId: string;
  agentId: string;
  environment: { token: string; home: string; cliDirectory: string };
  takesMcpServers: boolean;
};

/*
 * One stdio MCP server entry, as the ACP resources pass it to the Agent. The shape is ACP's own stdio server; the
 * ACP translator owns that type, so this module names it for itself (Spec 0011).
 */
export type ManagedMcpEntry = {
  name: string;
  command: string;
  args: string[];
  env: { name: string; value: string }[];
};

const { environment } = productCompatibility;

export class ManagedMcpServers {
  private readonly endpoints = new Map<string, Promise<McpEndpoint>>();
  private readonly failures = new Map<string, string>();
  /*
   * The sign-in each open Session was given for each server, so a Project that switches identity stops that
   * Session's calls rather than carrying them on as someone else (#2621). A Session is told its new identity when
   * it opens again, which is where this is written.
   */
  private readonly opened = new Map<string, Map<string, string | null>>();
  // The tokens Argo keeps for its own sign-ins, refreshed here rather than by whoever is calling (ADR-0065).
  public readonly tokens: McpTokens;
  public constructor(
    private readonly database: () => Database,
    public readonly secrets: McpSecrets,
    public readonly network: McpNetwork = {},
  ) {
    this.tokens = new McpTokens(secrets, (signInId, refresh) =>
      this.refreshed(signInId, refresh),
    );
  }
  /*
   * Argo refreshes against the authorization server the Connect registered with, under the client this Server Device
   * registered itself. A sign-in with no client behind it, a pasted token among them, is not Argo's to refresh.
   */
  private refreshed(signInId: string, refresh: string): Promise<Refreshed> {
    const client = readSignInOAuthClient(this.database(), signInId);

    if (!client) return Promise.resolve(null);

    return refreshAccess(
      this.network.fetch ?? globalThis.fetch,
      client,
      refresh,
    );
  }
  /*
   * One stdio entry per enabled server, named as the person named it, so the Agent sees each configured server by
   * name beside the distinct Argo MCP server (ADR-0065). The entry carries no credential: only where this Server is
   * and the Session's own token, which the broker presents to reach the server the Project enabled.
   */
  public readonly entries = (request: ManagedMcpRequest): ManagedMcpEntry[] => {
    const enabled = readEnabledMcpServers(this.database(), request.projectId);
    this.opened.delete(request.sessionId);

    if (!request.takesMcpServers) {
      for (const server of enabled) this.unsupported(server, request.agentId);

      return [];
    }

    this.opened.set(
      request.sessionId,
      new Map(enabled.map(({ id, signInId }) => [id, signInId])),
    );

    return enabled.map((server) => this.entry(server, request));
  };
  // A Session whose access has ended takes its identities with it; its next opening records them again.
  public readonly endSession = (sessionId: string): void => {
    this.opened.delete(sessionId);
  };
  private entry(
    server: EnabledMcpServer,
    { environment: access }: ManagedMcpRequest,
  ): ManagedMcpEntry {
    return {
      name: server.name,
      command: join(access.cliDirectory, productCompatibility.command),
      args: [mcpBrokerCommand, server.id],
      env: [
        { name: environment.home, value: access.home },
        { name: environment.token, value: access.token },
      ],
    };
  }
  private unsupported(server: EnabledMcpServer, agentId: string): void {
    this.failures.set(
      server.id,
      `${agentId} cannot use an MCP server ${productCompatibility.mcpServer} manages.`,
    );
  }
  // The last failure Argo could confirm for a server, which Settings reports beside it.
  public readonly failure = (serverId: string): string | null =>
    this.failures.get(serverId) ?? null;
  // How every row is read: the database as it is now, and the Secrets that say which sign-ins still hold a token.
  private reads(): McpReads {
    return {
      database: this.database(),
      secrets: this.secrets,
      failure: this.failure,
    };
  }
  public list(): Promise<McpServerRow[]> {
    const reads = this.reads();

    return Promise.all(
      readMcpServers(reads.database).map((server) =>
        withProjects(reads, server),
      ),
    );
  }
  public listForProject(projectId: string): Promise<McpProjectServer[]> {
    return readProjectMcpServers(this.reads(), projectId);
  }
  // Whether this Project has enabled any managed server, which its Session's own connection depends on.
  public readonly enabledIn = (projectId: string): boolean =>
    hasEnabledMcpServer(this.database(), projectId);
  public row(serverId: string): Promise<McpServerRow> {
    const reads = this.reads();

    return withProjects(reads, requireMcpServer(reads.database, serverId));
  }
  // One server's sign-ins and the Project on each, as a change to them answers (#2621).
  public async signIns(serverId: string): Promise<McpServerSignIns> {
    const { signIns, projects } = await this.row(serverId);

    return { serverId, signIns, projects };
  }
  // The Projects that selected one sign-in, which removing it asks each of them to replace (#2621).
  public signInProjects(
    serverId: string,
    signInId: string,
  ): McpServerProject[] {
    return readMcpServerProjects(this.database(), serverId).filter(
      (project) => project.signInId === signInId,
    );
  }
  public async tools(
    caller: McpCaller,
    target: string,
  ): Promise<McpBrokerTools> {
    const server = this.require(caller, target);

    return {
      name: server.name,
      ...(await this.reach(server, (endpoint) => endpoint.tools())),
    };
  }
  public call(
    caller: McpCaller,
    request: McpBrokerCall,
  ): Promise<McpBrokerResult> {
    const server = this.require(caller, request.server);

    return this.reach(server, (endpoint) =>
      endpoint.call(request.tool, request.arguments),
    );
  }
  /*
   * Read for every call, so disabling or removing the server, or calling it from a Project that never enabled it,
   * blocks the next call at once; requests already sent may have taken effect (ADR-0065).
   */
  private require(caller: McpCaller, serverId: string): EnabledMcpServer {
    const database = this.database();
    const server = readGrantedMcpServer(database, caller.projectId, serverId);

    if (!server) {
      this.forget(serverId);
      throw new Error(`This Project cannot use MCP server ${serverId}`);
    }

    if (
      server.signInId === null &&
      readMcpSignIns(database, serverId).length > 0
    )
      throw new Error(
        `MCP server ${server.name} needs a sign-in this Project selects.`,
      );

    this.sameIdentity(caller, server);

    return server;
  }
  /*
   * A Session calls as the identity it opened with: once its Project selects another, its calls stop here, and the
   * replacement reaches the Agent at the next Session open or resume (#2621).
   */
  private sameIdentity(caller: McpCaller, server: EnabledMcpServer): void {
    const opened = this.opened.get(caller.sessionId);

    if (!opened?.has(server.id)) return;

    if (opened.get(server.id) === server.signInId) return;

    throw new Error(
      `MCP server ${server.name} has another sign-in selected now; resume this Session to use it.`,
    );
  }
  private async reach<T>(
    server: EnabledMcpServer,
    ask: (endpoint: McpEndpoint) => Promise<T>,
  ): Promise<T> {
    try {
      const answer = await ask(await this.endpoint(server));
      this.failures.delete(server.id);

      return answer;
    } catch (cause) {
      this.endpoints.delete(connectionKey(server));
      const failure = `MCP server ${server.name} failed: ${reasonOf(cause)}`;
      this.failures.set(server.id, failure);
      throw new Error(failure, { cause });
    }
  }
  /*
   * One connection per server and sign-in: two Projects may select different identities for the same server, and
   * neither may ever be answered over the other's connection (ADR-0065).
   */
  private endpoint(server: EnabledMcpServer): Promise<McpEndpoint> {
    const key = connectionKey(server);
    const held = this.endpoints.get(key);

    if (held) return held;

    const opening = openMcpEndpoint(server, this.network, () =>
      this.credential(server),
    );

    this.endpoints.set(key, opening);

    return opening;
  }
  /*
   * Read for every request the endpoint is sent, so the token the Project's sign-in holds now is the one presented.
   * A sign-in with nothing kept fails this server alone, leaving the Session and its other tools usable (ADR-0065).
   */
  private async credential(server: EnabledMcpServer): Promise<string | null> {
    if (server.signInId === null) return null;

    const token = await this.tokens.lend(server.signInId);

    if (token !== null) return token;

    throw new Error(
      `MCP server ${server.name} has no saved token for the sign-in this Project selected.`,
    );
  }
  /*
   * A changed endpoint, a removed server or a Project's new choice of sign-in drops every connection Argo held to
   * that server, whichever sign-in it was opened under; the next call opens the one that is current.
   */
  public readonly forget = (serverId: string): void => {
    this.failures.delete(serverId);

    for (const [key, held] of this.endpoints)
      if (serverOfKey(key) === serverId) {
        this.endpoints.delete(key);
        void held.then((endpoint) => endpoint.close()).catch(() => {});
      }
  };
  public async close(): Promise<void> {
    const held = [...this.endpoints.values()];
    this.endpoints.clear();
    await Promise.all(
      held.map((endpoint) =>
        endpoint.then((open) => open.close()).catch(() => {}),
      ),
    );
  }
}

const connectionKey = ({ id, signInId }: EnabledMcpServer): string =>
  `${id}\u0000${signInId ?? ''}`;

const serverOfKey = (key: string): string => key.split('\u0000')[0] ?? key;

// What the person is told went wrong, kept to one line.
function reasonOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);

  return message.split('\n')[0] ?? message;
}
