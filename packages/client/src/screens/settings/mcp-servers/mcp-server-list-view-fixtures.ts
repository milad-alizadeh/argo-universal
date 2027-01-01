import type { McpServerListItem } from './mcp-server-list-view';

export const disconnectedSentry: McpServerListItem = {
  id: 'sentry',
  name: 'Sentry',
  state: 'Not connected',
};

export const connectedSentry: McpServerListItem = {
  ...disconnectedSentry,
  state: 'ada@example.com',
};
