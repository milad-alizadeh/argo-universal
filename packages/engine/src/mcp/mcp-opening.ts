import { join } from 'node:path';
import { mcpBrokerCommand } from '@repo/contracts/mcp/broker';
import { productCompatibility } from '@repo/contracts/product-identity';
import type { EnabledMcpServer } from './mcp-store';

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

/*
 * One stdio entry, named as the person named the server, so the Agent sees each configured server by name beside the
 * distinct Argo MCP server (ADR-0065). It carries no credential: only where this Server is and the Session's broker
 * token, which the broker presents to reach the server the Project enabled.
 */
export const mcpBrokerEntry = (
  server: EnabledMcpServer,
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

// What an Agent whose adapter drops the server list is reported as, rather than given servers it cannot start.
export const unsupportedByAgent = (agentId: string): string =>
  `${agentId} cannot use an MCP server ${productCompatibility.mcpServer} manages.`;
