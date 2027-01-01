import type {
  McpBrokerCall,
  McpBrokerResult,
  McpBrokerTools,
} from '@repo/contracts/mcp/broker';
import {
  wellKnownMcpServers,
  type McpRevocation,
  type McpServer,
  type McpServerRow,
  type McpSignInRow,
  type WellKnownMcpServerRow,
} from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import type { KeptToken } from '../plugins';
import {
  openMcpEndpoint,
  type McpEndpoint,
  type McpNetwork,
} from './mcp-client';
import { readSignInOAuthClient, type McpOAuthClient } from './mcp-oauth-store';
import {
  mcpBrokerEntry,
  type ManagedMcpEntry,
  type ManagedMcpRequest,
  type OpenSession,
} from './mcp-opening';
import { openMcpProcess } from './mcp-process';
import { reasonOf } from './mcp-reason';
import type { McpSecrets } from './mcp-secrets';
import { McpSignInGuard } from './mcp-sign-in-guard';
import { readMcpSignIn, signInRow } from './mcp-sign-ins';
import {
  findMcpServer,
  readMcpServers,
  readMcpServerState,
  readUsableMcpServers,
  requireMcpServer,
  type McpReads,
  type UsableMcpServer,
} from './mcp-store';
import { McpTokens } from './mcp-tokens';

// Who is asking: the Session whose token the broker presented, and so which sign-ins it was opened under.
export type McpCaller = { sessionId: string };

// A sign-in with what ending it needs, read before the rows that say so are written away.
export type HeldSignIn = { id: string; client: McpOAuthClient | null };

export class ManagedMcpServers {
  private readonly endpoints = new Set<HeldEndpoint>();
  private readonly failures = new Map<string, string>();
  private readonly sessions = new Map<string, OpenSession>();
  // The tokens Argo keeps for its own sign-ins, refreshed here rather than by whoever is calling (ADR-0065).
  private readonly tokens: McpTokens;
  // One browser sign-in at a time, because they share one loopback callback (`mcp-sign-in-guard.ts`).
  private readonly signInGuard = new McpSignInGuard();
  // The Agents that opened a Session here and take no MCP servers, which Settings names beside every server.
  private readonly unsupported = new Set<string>();
  public constructor(
    private readonly database: () => Database,
    private readonly secrets: McpSecrets,
    private readonly network: McpNetwork = {},
  ) {
    this.tokens = new McpTokens({ database, secrets, network });
  }
  // How this Server reaches a vendor and its authorization server; a test gives one that trusts its fixture.
  public readonly fetch = (): typeof globalThis.fetch =>
    this.network.fetch ?? globalThis.fetch;
  /*
   * How this Server reaches the outside for a Connect: the network, the owner's browser and how long they have in it.
   * They are the Server's own, so a sign-in reads them here rather than being handed a copy (#2622).
   */
  public readonly reachedThrough = (): McpNetwork => this.network;
  /*
   * One browser sign-in at a time: they all come back to the one loopback callback, so a second Connect is refused
   * outright rather than opening a browser of its own (#2622).
   */
  public readonly whileSigningIn = <T>(
    serverId: string,
    run: (cancelled: AbortSignal) => Promise<T>,
  ): Promise<T> => this.signInGuard.whileSigningIn(serverId, run);
  public readonly cancelSignIn = (serverId: string): void =>
    this.signInGuard.cancel(serverId);
  // The tokens one sign-in holds, pasted or authorized, kept where Secrets live and answered to nobody (ADR-0051).
  public readonly replaceSignInToken = (
    signInId: string,
    token: KeptToken,
  ): Promise<KeptToken | null> => this.tokens.replace(signInId, token);
  // Asks the vendor to revoke a token it issued for a Connect that then came to nothing.
  public readonly handBack = (
    client: McpOAuthClient | null,
    token: KeptToken,
  ): Promise<McpRevocation> => this.tokens.revoke(client, token);
  // The sign-in a server has now and the client it was made with, which removing either would leave unreadable.
  public readonly signInHeld = (serverId: string): HeldSignIn | null => {
    const signIn = readMcpSignIn(this.database(), serverId);

    return (
      signIn && {
        id: signIn.id,
        client: readSignInOAuthClient(this.database(), signIn.id),
      }
    );
  };
  /*
   * Ends a sign-in that the database no longer lets anyone use: its token leaves this computer first, whatever the
   * vendor then says, and the answer is only what the vendor confirmed (ADR-0065).
   */
  public readonly endSignIn = async ({
    id,
    client,
  }: HeldSignIn): Promise<McpRevocation> =>
    this.tokens.revoke(client, await this.tokens.forget(id));
  /*
   * One stdio entry per server this Server's Sessions may use, whatever the Project, so the Agent sees each by name
   * beside the distinct Argo MCP server (ADR-0065). The entry carries no credential: only where this Server is and the
   * Session's broker token, which the broker presents to reach the server.
   */
  public readonly entries = (request: ManagedMcpRequest): ManagedMcpEntry[] => {
    const usable = readUsableMcpServers(this.database());
    const given = request.takesMcpServers ? usable : [];

    this.sessions.set(request.sessionId, {
      grant: request.brokerToken,
      checkout: request.cwd,
      given: new Map(given.map(({ id, signInId }) => [id, signInId])),
    });

    if (!request.takesMcpServers) this.unsupported.add(request.agentId);

    return given.map((server) => mcpBrokerEntry(server, request));
  };
  // The last failure Argo could confirm for a server, which Settings reports beside it.
  public readonly failure = (serverId: string): string | null =>
    this.failures.get(serverId) ?? null;
  // How every row is read: the database as it is now, and the Secrets that say whether a sign-in holds a token.
  private reads(): McpReads {
    return {
      database: this.database(),
      secrets: this.secrets,
      failure: this.failure,
      unsupportedAgents: () => [...this.unsupported].sort(),
    };
  }
  public list(): Promise<McpServerRow[]> {
    return Promise.all(
      readMcpServers(this.database()).map((server) => this.rowOf(server)),
    );
  }
  public row(serverId: string): Promise<McpServerRow> {
    return this.rowOf(requireMcpServer(this.database(), serverId));
  }
  private async rowOf(server: McpServer): Promise<McpServerRow> {
    return {
      ...server,
      ...(await readMcpServerState(this.reads(), server.id)),
    };
  }
  // The curated list, each with the account this Server has connected for it (ADR-0065).
  public listWellKnown(): Promise<WellKnownMcpServerRow[]> {
    return Promise.all(
      wellKnownMcpServers.map(async (server) => ({
        ...server,
        ...(await readMcpServerState(this.reads(), server.id)),
        connecting: this.signInGuard.signingInTo(server.id),
      })),
    );
  }
  // The sign-in a server has after a change to it, as the change answers.
  public signIn(serverId: string): Promise<McpSignInRow> {
    const signIn = readMcpSignIn(this.database(), serverId);

    if (signIn) return signInRow(this.secrets, signIn);
    throw new Error(`MCP server ${serverId} has no sign-in`);
  }
  // Whether this Server has any managed server to broker, which every Session's own connection depends on.
  public readonly brokers = (): boolean =>
    readUsableMcpServers(this.database()).length > 0;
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
   * Read for every call, so disconnecting or removing the server blocks the next one at once, whatever the Session
   * was given when it opened; requests already sent may have taken effect (ADR-0065). What Argo held for the server
   * goes with the refusal.
   */
  private require(caller: McpCaller, serverId: string): UsableMcpServer {
    const server = this.usable(serverId);

    if (!server) {
      this.forget(serverId);
      throw new Error(this.unusable(serverId));
    }

    this.sameIdentity(caller, server);

    return server;
  }
  private usable(serverId: string): UsableMcpServer | undefined {
    return readUsableMcpServers(this.database()).find(
      ({ id }) => id === serverId,
    );
  }
  private unusable(serverId: string): string {
    const server = findMcpServer(this.database(), serverId);

    return server
      ? `MCP server ${server.name} is disconnected; connect it in Settings, then resume this Session.`
      : `This Server has no MCP server ${serverId}.`;
  }
  /*
   * A Session calls as the identity it opened with, and reaches no server it was not given then: once another account
   * is connected its calls stop here, and the new one reaches the Agent when the Session next opens (#2621).
   */
  private sameIdentity(caller: McpCaller, server: UsableMcpServer): void {
    const opened = this.sessions.get(caller.sessionId)?.given.get(server.id);

    if (opened === server.signInId) return;

    throw new Error(
      opened === undefined
        ? `MCP server ${server.name} was connected after this Session opened; resume this Session to use it.`
        : `MCP server ${server.name} is connected as another account now; resume this Session to use it.`,
    );
  }
  private async reach<T>(
    server: UsableMcpServer,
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
   * One held endpoint per server and sign-in, so no call is ever answered over a connection another account opened; a
   * local command is held per Session instead, so two Sessions running the same command share no process state
   * (ADR-0065).
   */
  private endpoint(server: UsableMcpServer, caller: McpCaller): HeldEndpoint {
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
   * An HTTPS server is reached over the network, presenting the token its sign-in holds; a local command is
   * started on demand in the Session's Checkout, with the values behind the variable names it was approved with.
   */
  private async open(
    server: UsableMcpServer,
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
   * Read for every request the endpoint is sent, so a call that was let through before a Disconnect or a change of
   * account still presents nothing after it. A sign-in with nothing kept fails this server alone, leaving the Session
   * and its other tools usable (ADR-0065).
   */
  private async credential(server: UsableMcpServer): Promise<string | null> {
    if (server.signInId === null) return null;

    const current = (): boolean =>
      this.usable(server.id)?.signInId === server.signInId;

    // Asked before the token is read too, so a sign-in just disconnected is never refreshed back to life.
    const token = current() ? await this.tokens.lend(server.signInId) : null;

    if (token !== null && current()) return token;

    throw new Error(
      `MCP server ${server.name} is not signed in any more; connect it in Settings.`,
    );
  }
  private checkoutOf({ sessionId }: McpCaller): string {
    const checkout = this.sessions.get(sessionId)?.checkout;

    if (checkout !== undefined) return checkout;
    throw new Error(`Session ${sessionId} has no open Checkout`);
  }
  /*
   * A changed endpoint or command, a removed server, or another sign-in drops every connection and process Argo held
   * for that server, whichever sign-in or Session it was opened under; the next call opens the one that is current.
   */
  public readonly forget = (serverId: string): void => {
    this.failures.delete(serverId);
    this.dropWhere((held) => held.serverId === serverId);
  };
  /*
   * A server the person pointed somewhere else is not the one any open Session was given, so none of them may call it
   * until it opens again: a server with no sign-in has no identity whose change would stop them.
   */
  public readonly withdraw = (serverId: string): void => {
    this.forget(serverId);

    for (const { given } of this.sessions.values()) given.delete(serverId);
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
   * that has run for weeks keeps nothing for a Session that has ended; a next opening records both again anyway. An
   * access released after the Session opened again under another leaves what that opening recorded.
   */
  public readonly releaseSession = (
    sessionId: string,
    grant: ManagedMcpRequest['brokerToken'],
  ): void => {
    if (this.sessions.get(sessionId)?.grant !== grant) return;

    this.sessions.delete(sessionId);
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
    this.sessions.clear();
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
  // The sign-in it was opened under, so another account is never answered over the connection it replaced.
  signInId: string | null;
  endpoint: Promise<McpEndpoint>;
};
