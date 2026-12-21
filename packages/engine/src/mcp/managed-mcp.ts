import { join } from 'node:path';
import {
  mcpBrokerCommand,
  type McpBrokerCall,
  type McpBrokerResult,
  type McpBrokerTools,
} from '@repo/contracts/mcp/broker';
import type {
  McpProjectServer,
  McpServerRow,
} from '@repo/contracts/operations';
import { productCompatibility } from '@repo/contracts/product-identity';
import type { Database } from '@repo/db';
import {
  openMcpEndpoint,
  type McpEndpoint,
  type McpNetwork,
} from './mcp-client';
import {
  readEnabledMcpServers,
  readGrantedMcpServer,
  readMcpServers,
  readProjectMcpServers,
  requireMcpServer,
  withProjects,
  type EnabledMcpServer,
} from './mcp-store';

// Who is asking: the Session whose token the broker presented, and so which Project's grants apply.
export type McpCaller = { sessionId: string; projectId: string };

/*
 * What the ACP resources hand over for one Session's opening. `brokerToken` is the Session's broker-scoped token,
 * which reaches the brokered MCP procedures and no Operation, so Agent access off can broker without handing the
 * Agent anything that access governs; `takesMcpServers` is false for an Agent whose adapter drops the list
 * altogether, which is then reported rather than given servers it cannot start.
 */
export type ManagedMcpRequest = {
  sessionId: string;
  projectId: string;
  agentId: string;
  environment: { home: string; cliDirectory: string };
  brokerToken: () => string;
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
  public constructor(
    private readonly database: () => Database,
    private readonly network: McpNetwork = {},
  ) {}
  /*
   * One stdio entry per enabled server, named as the person named it, so the Agent sees each configured server by
   * name beside the distinct Argo MCP server (ADR-0065). The entry carries no credential: only where this Server is
   * and the Session's broker token, which the broker presents to reach the server the Project enabled.
   */
  public readonly entries = (request: ManagedMcpRequest): ManagedMcpEntry[] => {
    const enabled = readEnabledMcpServers(this.database(), request.projectId);

    if (!request.takesMcpServers) {
      for (const server of enabled) this.unsupported(server, request.agentId);

      return [];
    }

    return enabled.map((server) => this.entry(server, request));
  };
  private entry(
    server: EnabledMcpServer,
    { environment: access, brokerToken }: ManagedMcpRequest,
  ): ManagedMcpEntry {
    return {
      name: server.name,
      command: join(access.cliDirectory, productCompatibility.command),
      args: [mcpBrokerCommand, server.id],
      env: [
        { name: environment.home, value: access.home },
        { name: environment.token, value: brokerToken() },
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
  public list(): McpServerRow[] {
    const database = this.database();

    return readMcpServers(database).map((server) =>
      withProjects(database, this.failure, server),
    );
  }
  public listForProject(projectId: string): McpProjectServer[] {
    return readProjectMcpServers(this.database(), this.failure, projectId);
  }
  public row(serverId: string): McpServerRow {
    const database = this.database();

    return withProjects(
      database,
      this.failure,
      requireMcpServer(database, serverId),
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
    const server = readGrantedMcpServer(
      this.database(),
      caller.projectId,
      serverId,
    );

    if (server) return server;
    this.endpoints.delete(serverId);
    throw new Error(`This Project cannot use MCP server ${serverId}`);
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
      this.endpoints.delete(server.id);
      const failure = `MCP server ${server.name} failed: ${reasonOf(cause)}`;
      this.failures.set(server.id, failure);
      throw new Error(failure, { cause });
    }
  }
  private endpoint(server: EnabledMcpServer): Promise<McpEndpoint> {
    const held = this.endpoints.get(server.id);

    if (held) return held;

    const opening = openMcpEndpoint(server, this.network);
    this.endpoints.set(server.id, opening);

    return opening;
  }
  // A changed endpoint or a removed server drops the connection Argo held to it; the next call opens the new one.
  public readonly forget = (serverId: string): void => {
    const held = this.endpoints.get(serverId);
    this.endpoints.delete(serverId);
    this.failures.delete(serverId);
    void held?.then((endpoint) => endpoint.close()).catch(() => {});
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

// What the person is told went wrong, kept to one line.
function reasonOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);

  return message.split('\n')[0] ?? message;
}
