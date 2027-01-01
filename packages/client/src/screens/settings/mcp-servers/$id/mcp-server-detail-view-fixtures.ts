import type { McpServerDetailLoad } from './mcp-server-detail-view';

export const newServer = {
  status: 'loaded',
  name: 'Sentry',
  url: 'https://mcp.sentry.dev/mcp',
  state: 'disconnected',
  accountName: null,
  failure: null,
  unsupportedAgents: [],
} satisfies McpServerDetailLoad;

export const connectedServer = {
  ...newServer,
  state: 'connected',
  accountName: 'ada@example.com',
} satisfies McpServerDetailLoad;

export const connectingServer = {
  ...newServer,
  state: 'connecting',
} satisfies McpServerDetailLoad;

export const disconnectedServer = {
  ...connectedServer,
  state: 'disconnected',
} satisfies McpServerDetailLoad;

export const unnamedServer = {
  ...connectedServer,
  accountName: null,
} satisfies McpServerDetailLoad;

export const failingServer = {
  ...connectedServer,
  failure: 'Sentry could not be reached.',
  unsupportedAgents: ['Cursor'],
} satisfies McpServerDetailLoad;
