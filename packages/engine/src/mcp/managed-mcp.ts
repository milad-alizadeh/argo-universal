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
  McpServerProject,
  McpServerRow,
  McpServerSignIns,
} from '@repo/contracts/operations';
import { productCompatibility } from '@repo/contracts/product-identity';
import type { Database } from '@repo/db';
import {
  openMcpEndpoint,
  type McpEndpoint,
  type McpNetwork,
} from './mcp-client';
import { openMcpProcess } from './mcp-process';
import { reasonOf } from './mcp-reason';
import type { McpSecrets } from './mcp-secrets';
import { McpSignInGuard } from './mcp-sign-in-guard';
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
import { mcpTokens, type McpTokens } from './mcp-tokens';
import type { KeptToken } from '../plugins';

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
  /*
   * The sign-in each open Session was given for each server, so a Project that switches identity stops that
   * Session's calls rather than carrying them on as someone else (#2621). A Session is told its new identity when
   * it opens again, which is where this is written.
   */
  private readonly opened = new Map<string, Map<string, string | null>>();
  // The tokens Argo keeps for its own sign-ins, refreshed here rather than by whoever is calling (ADR-0065).
  private readonly tokens: McpTokens;
  // One browser sign-in at a time, because they share one loopback callback (`mcp-sign-in-guard.ts`).
  private readonly signInGuard = new McpSignInGuard();
  // Where each open Session runs, read when one of its local MCP processes is started on demand.
  private readonly checkouts = new Map<string, string>();
  public constructor(
    private readonly database: () => Database,
    private readonly secrets: McpSecrets,
    private readonly network: McpNetwork = {},
  ) {
    this.tokens = mcpTokens({ database, secrets, network });
  }
  // How this Server reaches a vendor and its authorization server; a test gives one that trusts its fixture.
  public readonly fetch = (): typeof globalThis.fetch =>
    this.network.fetch ?? globalThis.fetch;
  /*
   * How the owner's browser is opened for a Connect and how long they have in it. Both are the Server's own, so a
   * sign-in reads them here rather than carrying a copy of the network around (#2622).
   */
  public readonly browsing = (): Pick<
    McpNetwork,
    'openBrowser' | 'consentLimitMs'
  > => ({
    openBrowser: this.network.openBrowser,
    consentLimitMs: this.network.consentLimitMs,
  });
  /*
   * One browser sign-in at a time: they all come back to the one loopback callback, so a second Connect is refused
   * outright rather than opening a browser of its own (#2622).
   */
  public readonly whileSigningIn = <T>(run: () => Promise<T>): Promise<T> =>
    this.signInGuard.whileSigningIn(run);
  // The tokens one sign-in holds, kept where Secrets live and answered to nobody (ADR-0051).
  public readonly keepSignInToken = (
    signInId: string,
    token: KeptToken,
  ): Promise<void> => this.tokens.keep(signInId, token);
  // A sign-in that goes takes its token off this computer with it (ADR-0065).
  public readonly forgetSignIns = (
    signInIds: readonly string[],
  ): Promise<void> => this.secrets.forget(signInIds);
  // A pasted token, which is a sign-in's Secret like any other.
  public readonly keepPastedToken = (
    signInId: string,
    token: string,
  ): Promise<void> => this.secrets.keep(signInId, token);
  /*
   * One stdio entry per enabled server, named as the person named it, so the Agent sees each configured server by
   * name beside the distinct Argo MCP server (ADR-0065). The entry carries no credential: only where this Server is
   * and the Session's broker token, which the broker presents to reach the server the Project enabled.
   */
  public readonly entries = (request: ManagedMcpRequest): ManagedMcpEntry[] => {
    const enabled = readEnabledMcpServers(this.database(), request.projectId);
    this.opened.delete(request.sessionId);
    this.checkouts.set(request.sessionId, request.cwd);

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
    const server = readGrantedMcpServer(
      this.database(),
      caller.projectId,
      serverId,
    );

    if (!server) {
      this.failures.delete(serverId);
      this.dropWhere(
        (held) =>
          held.serverId === serverId &&
          (held.sessionId === undefined || held.sessionId === caller.sessionId),
      );
      throw new Error(`This Project cannot use MCP server ${serverId}`);
    }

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

    const token = await this.tokens.lend(server.signInId);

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
  /*
   * The value behind one of a local command's variable names, set or cleared by the person (ADR-0065). Every
   * process Argo holds for that server is dropped with it, so the next one starts with the value as it is now.
   */
  public readonly setEnvironmentSecret = (
    server: Pick<McpServer, 'id'>,
    name: string,
    value: string | null,
  ): Promise<void> => this.secrets.keepEnvironment(server, name, value);
  /*
   * The Secrets behind a replaced or removed server's variable names, which its replacement does not inherit. Only a
   * local command has such names, so an HTTPS server has nothing to forget.
   */
  public readonly forgetSecrets = (server: McpServer): Promise<void> =>
    server.kind === 'command'
      ? this.secrets.forgetEnvironment(server)
      : Promise.resolve();
  /*
   * The end of a Session's access, which `resource-policy.ts` releases with its token: the Agent can make no new
   * brokered call, and the Session's own local MCP processes are stopped with their process groups (ADR-0065). What
   * the Session holds goes with it — its Checkout and the sign-in each of its servers was opened under — so a Server
   * that has run for weeks keeps nothing for a Session that has ended; a next opening records both again anyway.
   */
  public readonly releaseSession = (sessionId: string): void => {
    this.checkouts.delete(sessionId);
    this.opened.delete(sessionId);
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
    this.opened.clear();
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
