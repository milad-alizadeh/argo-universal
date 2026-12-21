import { z } from 'zod';
import { productName } from '../product-identity';
import { McpServerSignIns } from './mcp-sign-ins';

/*
 * One server on the short curated list Settings offers beside the configured ones (ADR-0065). `mark` names the brand
 * mark the App draws; the asset itself is the App's, so this says only which one. `url` is the endpoint a Connect
 * adds, which the person may still change afterwards like any other server.
 */
export const WellKnownMcpServer = z.strictObject({
  id: z.string(),
  name: z.string(),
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
    mark: 'sentry',
    url: 'https://mcp.sentry.dev/mcp',
  },
];

// What a finished Connect answers: the sign-in it signed in as, beside every sign-in the server has now.
export const McpConnected = z.strictObject({
  ...McpServerSignIns.shape,
  signInId: z.string(),
});

export type McpConnected = z.infer<typeof McpConnected>;

const personOnly = 'person-only';

const mcpWords = ['mcp', 'server', 'sign-in'] as const;

export const mcpOAuthOperations = {
  'mcp.listWellKnown': {
    id: 'mcp.listWellKnown',
    label: 'List the MCP servers with Connect',
    icon: 'mcp',
    description: `List the well-known MCP servers ${productName} can connect to in the browser, with the endpoint each one uses.`,
    params: z.strictObject({}).default({}),
    result: z.array(WellKnownMcpServer),
    tier: 'read',
    policy: personOnly,
    keywords: [...mcpWords, 'connect', 'oauth', 'settings'],
  },
  'mcp.connect': {
    id: 'mcp.connect',
    label: 'Connect an MCP server in the browser',
    icon: 'mcp',
    description: `Sign in to an MCP server in the browser on the Server Device. ${productName} keeps and refreshes the tokens in this computer's secret store and grants them to no Project.`,
    params: z.strictObject({
      serverId: z.string().min(1),
      label: z.string().min(1),
      // The sign-in being connected again, which only the same verified identity may take over.
      signInId: z.string().min(1).optional(),
    }),
    result: McpConnected,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'connect', 'oauth', 'browser', 'sentry'],
  },
} as const;
