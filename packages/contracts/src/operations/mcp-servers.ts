import { z } from 'zod';
import { mcpServerColumns } from '../columns';
import { productName } from '../product-identity';
import { McpServerProject, McpSignInRow } from './mcp-sign-ins';

/*
 * One MCP server the Server owns (ADR-0065). `env` names the environment variables a command is given; a value is
 * never read back, because it lives in the OS secret store (ADR-0051). The OAuth client this Server Device registered
 * is the Server's own business and stays there (#2622).
 */
export const McpServer = z.strictObject({
  ...mcpServerColumns.omit({ args: true, env: true, oauthClient: true }).shape,
  args: z.array(z.string()),
  env: z.array(z.string()),
});

export type McpServer = z.infer<typeof McpServer>;

// A configured server as Settings reads it: its sign-ins, where it is enabled, and the last failure Argo could confirm.
export const McpServerRow = z.strictObject({
  ...McpServer.shape,
  signIns: z.array(McpSignInRow),
  projects: z.array(McpServerProject),
  failure: z.string().nullable(),
});

export type McpServerRow = z.infer<typeof McpServerRow>;

/*
 * A configured server as one Project reads it: whether that Project enabled it, and which sign-in it selected. The
 * label travels with the server so the App draws the two together (#2619).
 */
export const McpProjectServer = z.strictObject({
  ...McpServer.shape,
  signIns: z.array(McpSignInRow),
  enabled: z.boolean(),
  signInId: z.string().nullable(),
  signInLabel: z.string().nullable(),
  failure: z.string().nullable(),
});

export type McpProjectServer = z.infer<typeof McpProjectServer>;

const ServerDefinition = McpServer.omit({ id: true, createdAt: true }).partial({
  url: true,
  command: true,
  args: true,
  env: true,
});

// Every MCP Operation shares these search words; each adds its own verb.
const mcpWords = ['mcp', 'server'] as const;

// Adding, changing and enabling a managed MCP server is the person's alone (ADR-0065): no Agent may reach them.
const personOnly = 'person-only';

const ServerTarget = z.strictObject({ id: z.string().min(1) });

const ProjectServerTarget = z.strictObject({
  projectId: z.string().min(1),
  serverId: z.string().min(1),
});

const ProjectTarget = z.strictObject({ projectId: z.string().min(1) });

export const mcpServerOperations = {
  'mcp.list': {
    id: 'mcp.list',
    label: 'List MCP servers',
    icon: 'mcp',
    description: `List the MCP servers ${productName} manages, with the Projects each is enabled for.`,
    params: z.strictObject({}).default({}),
    result: z.array(McpServerRow),
    tier: 'read',
    policy: personOnly,
    keywords: [...mcpWords, 'tools', 'settings'],
  },
  'mcp.add': {
    id: 'mcp.add',
    label: 'Add an MCP server',
    icon: 'mcp',
    description:
      'Add an MCP server. It stays off in every Project until one enables it.',
    params: ServerDefinition.strict(),
    result: McpServerRow,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'add', 'settings'],
  },
  'mcp.update': {
    id: 'mcp.update',
    label: 'Change an MCP server',
    icon: 'mcp',
    description:
      'Change an MCP server. A new endpoint or command drops every Project grant it had.',
    params: z.strictObject({
      ...ServerTarget.shape,
      ...ServerDefinition.partial().shape,
    }),
    result: McpServerRow,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'edit', 'endpoint', 'settings'],
  },
  'mcp.remove': {
    id: 'mcp.remove',
    label: 'Remove an MCP server',
    icon: 'mcp',
    description:
      'Remove an MCP server, which blocks new calls to it in running Sessions.',
    params: ServerTarget,
    result: z.strictObject({}),
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'remove', 'revoke', 'settings'],
  },
  'mcp.setSecret': {
    id: 'mcp.setSecret',
    label: "Set a local MCP server's Secret",
    icon: 'mcp',
    description: `Set the value behind one environment variable a local MCP server was configured with. ${productName} keeps it in this computer's secret store, hands it to the command alone and never reads it back. Leave the value out to clear it.`,
    params: z.strictObject({
      ...ServerTarget.shape,
      name: z.string().min(1),
      value: z.string().min(1).nullish(),
    }),
    result: McpServerRow,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'secret', 'environment', 'variable', 'settings'],
  },
  'mcp.listForProject': {
    id: 'mcp.listForProject',
    label: "List a Project's MCP servers",
    icon: 'mcp',
    description:
      'List every MCP server with whether this Project has enabled it and which sign-in it selected.',
    params: ProjectTarget,
    result: z.array(McpProjectServer),
    tier: 'read',
    policy: personOnly,
    keywords: [...mcpWords, 'project', 'settings'],
  },
  'mcp.enable': {
    id: 'mcp.enable',
    label: 'Enable an MCP server for a Project',
    icon: 'mcp',
    description:
      "Enable an MCP server for one Project. Its Sessions gain every tool the selected sign-in reaches, including the vendor's write tools.",
    params: z.strictObject({
      ...ProjectServerTarget.shape,
      signInId: z.string().min(1).nullish(),
    }),
    result: McpProjectServer,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'enable', 'grant', 'project'],
  },
  'mcp.disable': {
    id: 'mcp.disable',
    label: 'Disable an MCP server for a Project',
    icon: 'mcp',
    description:
      "Disable an MCP server for one Project, which blocks new calls from that Project's running Sessions.",
    params: ProjectServerTarget,
    result: z.strictObject({}),
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'disable', 'revoke', 'project'],
  },
} as const;
