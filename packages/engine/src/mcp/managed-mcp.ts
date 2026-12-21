import { join } from 'node:path';
import {
  mcpBrokerCommand,
  type McpBrokerCall,
  type McpBrokerResult,
  type McpBrokerTools,
} from '@repo/contracts/mcp/broker';
import type {
  McpProjectServer,
  McpServer,
  McpServerRow,
} from '@repo/contracts/operations';
import { productCompatibility } from '@repo/contracts/product-identity';
import type { Database } from '@repo/db';
import {
  openMcpEndpoint,
  type McpEndpoint,
  type McpNetwork,
} from './mcp-client';
import { openMcpProcess } from './mcp-process';
import type { McpSecrets } from './mcp-secrets';
import { readMcpSignIns } from './mcp-sign-ins';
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
  // The Session's Checkout, which its local MCP processes run in (ADR-0065).
  cwd: string;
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
  private readonly endpoints = new Set<HeldEndpoint>();
  private readonly failures = new Map<string, string>();
  // Where each open Session runs, read when one of its local MCP processes is started on demand.
  private readonly checkouts = new Map<string, string>();
  public constructor(
    private readonly database: () => Database,
    public readonly secrets: McpSecrets,
    private readonly network: McpNetwork = {},
  ) {}
  /*
   * One stdio entry per enabled server, named as the person named it, so the Agent sees each configured server by
   * name beside the distinct Argo MCP server (ADR-0065). The entry carries no credential: only where this Server is
   * and the Session's broker token, which the broker presents to reach the server the Project enabled.
   */
  public readonly entries = (request: ManagedMcpRequest): ManagedMcpEntry[] => {
    const enabled = readEnabledMcpServers(this.database(), request.projectId);
    this.checkouts.set(request.sessionId, request.cwd);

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
      ...(await this.reach(server, caller, (endpoint) => endpoint.tools())),
    };
  }
  public call(
    caller: McpCaller,
    request: McpBrokerCall,
  ): Promise<McpBrokerResult> {
    const server = this.require(caller, request.server);

    return this.reach(server, caller, (endpoint) =>
      endpoint.call(request.tool, request.arguments),
    );
  }
  /*
   * Read for every call, so disabling or removing the server, or calling it from a Project that never enabled it,
   * blocks the next call at once; requests already sent may have taken effect (ADR-0065). What Argo held for this
   * caller goes with the refusal, leaving another Project's own process alone.
   */
  private require(caller: McpCaller, serverId: string): EnabledMcpServer {
    const database = this.database();
    const server = readGrantedMcpServer(database, caller.projectId, serverId);

    if (!server) {
      this.failures.delete(serverId);
      this.dropWhere(
        (held) =>
          held.serverId === serverId &&
          (held.sessionId === undefined || held.sessionId === caller.sessionId),
      );
      throw new Error(`This Project cannot use MCP server ${serverId}`);
    }

    if (
      server.signInId === null &&
      readMcpSignIns(database, serverId).length > 0
    )
      throw new Error(
        `MCP server ${server.name} needs a sign-in this Project selects.`,
      );

    return server;
  }
  private async reach<T>(
    server: EnabledMcpServer,
    caller: McpCaller,
    ask: (endpoint: McpEndpoint) => Promise<T>,
  ): Promise<T> {
    const held = this.endpoint(server, caller);

    try {
      const answer = await ask(await held.endpoint);
      this.failures.delete(server.id);

      return answer;
    } catch (cause) {
      this.drop(held);
      const failure = `MCP server ${server.name} failed: ${reasonOf(cause)}`;
      this.failures.set(server.id, failure);
      throw new Error(failure, { cause });
    }
  }
  /*
   * One held endpoint per server and sign-in, since two Projects may select different identities for the same server
   * and neither may ever be answered over the other's connection; a local command is held per Session instead, so two
   * Projects running the same command share no process state (ADR-0065).
   */
  private endpoint(server: EnabledMcpServer, caller: McpCaller): HeldEndpoint {
    const sessionId = server.kind === 'command' ? caller.sessionId : undefined;

    const found = [...this.endpoints].find(
      (item) =>
        item.serverId === server.id &&
        item.sessionId === sessionId &&
        item.signInId === server.signInId,
    );

    if (found) return found;

    const held: HeldEndpoint = {
      serverId: server.id,
      sessionId,
      signInId: server.signInId,
      endpoint: this.open(server, caller),
    };

    this.endpoints.add(held);

    return held;
  }
  /*
   * An HTTPS server is reached over the network, presenting the token the Project's sign-in holds; a local command is
   * started on demand in the Session's Checkout, with the values behind the variable names it was approved with.
   */
  private async open(
    server: EnabledMcpServer,
    caller: McpCaller,
  ): Promise<McpEndpoint> {
    if (server.kind !== 'command')
      return openMcpEndpoint(server, this.network, () =>
        this.credential(server),
      );

    return openMcpProcess(server, {
      cwd: this.checkoutOf(caller),
      env: await this.secrets.readEnvironment(server),
    });
  }
  /*
   * Read for every request the endpoint is sent, so the token the Project's sign-in holds now is the one presented.
   * A sign-in with nothing kept fails this server alone, leaving the Session and its other tools usable (ADR-0065).
   */
  private async credential(server: EnabledMcpServer): Promise<string | null> {
    if (server.signInId === null) return null;

    const token = await this.secrets.read(server.signInId);

    if (token !== null) return token;

    throw new Error(
      `MCP server ${server.name} has no saved token for the sign-in this Project selected.`,
    );
  }
  private checkoutOf({ sessionId }: McpCaller): string {
    const checkout = this.checkouts.get(sessionId);

    if (checkout !== undefined) return checkout;
    throw new Error(`Session ${sessionId} has no open Checkout`);
  }
  /*
   * A changed endpoint or command, a removed server, or a Project's new choice of sign-in drops every connection and
   * process Argo held for that server, whichever sign-in or Session it was opened under; the next call opens the one
   * that is current, which the Project must have enabled again first.
   */
  public readonly forget = (serverId: string): void => {
    this.failures.delete(serverId);
    this.dropWhere((held) => held.serverId === serverId);
  };
  // The Secrets behind a replaced or removed server's variable names, which its replacement does not inherit.
  public readonly forgetSecrets = (
    server: Pick<McpServer, 'id' | 'env'>,
  ): Promise<void> => this.secrets.forgetEnvironment(server);
  /*
   * The end of a Session's access, which `resource-policy.ts` releases with its token: the Agent can make no new
   * brokered call, and the Session's own local MCP processes are stopped with their process groups (ADR-0065).
   */
  public readonly releaseSession = (sessionId: string): void => {
    this.checkouts.delete(sessionId);
    this.dropWhere((held) => held.sessionId === sessionId);
  };
  private dropWhere(matches: (held: HeldEndpoint) => boolean): void {
    for (const held of [...this.endpoints].filter(matches)) this.drop(held);
  }
  private drop(held: HeldEndpoint): void {
    this.endpoints.delete(held);
    void held.endpoint.then((endpoint) => endpoint.close()).catch(() => {});
  }
  public async close(): Promise<void> {
    const held = [...this.endpoints];
    this.endpoints.clear();
    this.checkouts.clear();
    await Promise.all(
      held.map(({ endpoint }) =>
        endpoint.then((open) => open.close()).catch(() => {}),
      ),
    );
  }
}

// One endpoint Argo holds: the server it reaches and, for a local command, the Session whose process it is.
type HeldEndpoint = {
  serverId: string;
  sessionId: string | undefined;
  // The sign-in it was opened under, so a Project's new choice is never answered over the identity it replaced.
  signInId: string | null;
  endpoint: Promise<McpEndpoint>;
};

// What the person is told went wrong, kept to one line.
function reasonOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);

  return message.split('\n')[0] ?? message;
}
