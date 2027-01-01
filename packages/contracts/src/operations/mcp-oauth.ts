import { z } from 'zod';
import { productName } from '../product-identity';
import { McpSignInRow } from './mcp-sign-ins';

/*
 * One server on the short curated list Settings offers (ADR-0065). Its `id` is also the id of the MCP server a
 * Connect keeps, so a Server has one of each at most; that row exists only once a Connect finished. `name` is what
 * the person reads and `serverName` what the Agent sees: apart from the vendor's own name, so it never collides with a
 * server the Agent was configured with itself. `mark` names the brand mark, whose asset is the App's.
 */
export const WellKnownMcpServer = z.strictObject({
  id: z.string(),
  name: z.string(),
  serverName: z.string(),
  mark: z.string(),
  url: z.url(),
});

export type WellKnownMcpServer = z.infer<typeof WellKnownMcpServer>;

/*
 * Sentry is the first Connect candidate (ADR-0065). It registers its own public OAuth client on each Server Device,
 * so no client ID is built in; the endpoint is the only thing this list has to carry.
 */
export const wellKnownMcpServers: readonly WellKnownMcpServer[] = [
  {
    id: 'sentry',
    name: 'Sentry',
    serverName: 'argo-sentry',
    mark: 'sentry',
    url: 'https://mcp.sentry.dev/mcp',
  },
];

// The list as Settings draws it: each server on it, and the one this Server has connected for it, if any.
export const WellKnownMcpServerRow = z.strictObject({
  ...WellKnownMcpServer.shape,
  signIn: McpSignInRow.nullable(),
  failure: z.string().nullable(),
  unsupportedAgents: z.array(z.string()),
  // A Connect is waiting in the browser on the Server Device now, whichever Device asked for it.
  connecting: z.boolean(),
});

export type WellKnownMcpServerRow = z.infer<typeof WellKnownMcpServerRow>;

// What a finished Connect answers: the account the server is connected as now.
export const McpConnected = z.strictObject({
  serverId: z.string(),
  signIn: McpSignInRow,
});

export type McpConnected = z.infer<typeof McpConnected>;

const personOnly = 'person-only';

const mcpWords = ['mcp', 'server', 'sign-in'] as const;

export const mcpOAuthOperations = {
  'mcp.listWellKnown': {
    id: 'mcp.listWellKnown',
    label: 'List the MCP servers with Connect',
    icon: 'mcp',
    description: `List the well-known MCP servers ${productName} can connect to in the browser, with the account each is connected as on this Server.`,
    params: z.strictObject({}).default({}),
    result: z.array(WellKnownMcpServerRow),
    tier: 'read',
    policy: personOnly,
    keywords: [...mcpWords, 'connect', 'oauth', 'settings'],
  },
  'mcp.connect': {
    id: 'mcp.connect',
    label: 'Connect an MCP server in the browser',
    icon: 'mcp',
    description: `Sign in to an MCP server in the browser on the Server Device. ${productName} keeps and refreshes the tokens in this computer's secret store. The account replaces any other this server was connected as, and Sessions in every Project can use it.`,
    params: z.strictObject({ serverId: z.string().min(1) }),
    result: McpConnected,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'connect', 'oauth', 'browser', 'sentry'],
  },
  'mcp.cancelConnect': {
    id: 'mcp.cancelConnect',
    label: 'Cancel connecting an MCP server',
    icon: 'mcp',
    description:
      'Give up a sign-in still waiting in the browser, so another can start. The account the server had stays connected.',
    params: z.strictObject({ serverId: z.string().min(1) }),
    result: z.strictObject({}),
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'connect', 'cancel', 'browser'],
  },
} as const;
