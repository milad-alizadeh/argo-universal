import { join } from 'node:path';
import { mcpBrokerCommand } from '@repo/contracts/mcp/broker';
import { productCompatibility } from '@repo/contracts/product-identity';
import type { McpEndpoint } from './mcp-client';
import type { UsableMcpServer } from './mcp-store';

/*
 * What the ACP resources hand over for one Session's opening. `brokerToken` is the Session's broker-scoped token,
 * which reaches the brokered MCP procedures and no Operation, so Agent access off can broker without handing the
 * Agent anything that access governs; `takesMcpServers` is false for an Agent whose adapter drops the list
 * altogether, which is then reported rather than given servers it cannot start.
 */
export type ManagedMcpRequest = {
  sessionId: string;
  agentId: string;
  // The Session's Checkout, which its local MCP processes run in (ADR-0065).
  cwd: string;
  environment: { home: string; cliDirectory: string };
  brokerToken: () => string;
  takesMcpServers: boolean;
};

/*
 * What an open Session was given, written each time it opens. The sign-in of each of its servers is kept so connecting
 * another account stops its calls rather than carrying them on as someone else, until it opens again (#2621).
 */
export type OpenSession = {
  // Which opening this is, told apart by its access's own broker token.
  grant: ManagedMcpRequest['brokerToken'];
  // Where it runs, read when one of its local MCP processes is started on demand.
  checkout: string;
  given: Map<string, string | null>;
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

/*
 * One stdio entry, named as the person named the server, so the Agent sees each configured server by name beside the
 * distinct Argo MCP server (ADR-0065). It carries no credential: only where this Server is and the Session's broker
 * token, which the broker presents to reach the server.
 */
export const mcpBrokerEntry = (
  server: UsableMcpServer,
  { environment: access, brokerToken }: ManagedMcpRequest,
): ManagedMcpEntry => ({
  name: server.name,
  command: join(access.cliDirectory, productCompatibility.command),
  args: [mcpBrokerCommand, server.id],
  env: [
    { name: environment.home, value: access.home },
    { name: environment.token, value: brokerToken() },
  ],
});

// One endpoint Argo holds: the server it reaches and, for a local command, the Session whose process it is.
export type HeldEndpoint = {
  serverId: string;
  sessionId: string | undefined;
  // The sign-in it was opened under, so another account is never answered over the connection it replaced.
  signInId: string | null;
  endpoint: Promise<McpEndpoint>;
};
