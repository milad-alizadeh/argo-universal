/*
 * Every route of the App, by whether Apple Handoff may carry it (ADR-0076). A new route goes in one of the two; the
 * App's route test fails until it does.
 */
export const appleHandoffRoutes = {
  offered: [
    '/',
    '/sessions',
    '/sessions/[id]',
    '/scheduled',
    '/scheduled/[id]',
    '/plugins/[...path]',
    '/settings',
    '/settings/accounts',
    '/settings/accounts/[id]',
    '/settings/agent-access',
    '/settings/agents',
    '/settings/agents/[id]',
    '/settings/composer',
    '/settings/connection',
    '/settings/conversation',
    '/settings/devices',
    '/settings/mcp-servers',
    '/settings/mcp-servers/[id]',
    '/settings/notifications',
    '/settings/plugins',
    '/settings/plugins/[id]',
    '/settings/plugins/slots/[id]',
    '/settings/projects',
    '/settings/projects/[name]',
    '/settings/projects/new',
    '/settings/servers',
    '/settings/servers/[id]',
  ],
  excluded: [
    '/+not-found',
    '/open/[...link]',
    // Pairing, in and out of Settings: either can carry a Pairing Ticket.
    '/pair',
    '/settings/servers/add',
    // Opening it starts the Plugin, and a handed-off place only navigates.
    '/settings/plugins/sign-in/[id]',
    // A pushed Screen, a sheet included, exists only in memory.
    '/screen/[id]',
    '/sheet/[id]',
    // Dev tools.
    '/story-stack/[story]',
    '/story-stack/[story]/[screen]',
    '/storybook',
  ],
} as const;

// The App declares this type in its config and may not import Contracts itself.
export { appleHandoffActivityType } from '@repo/contracts/product-identity';
