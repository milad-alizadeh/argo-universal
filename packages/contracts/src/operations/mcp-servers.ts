import { z } from 'zod';
import { mcpServerColumns } from '../columns';
import { productName } from '../product-identity';
import { McpServerProject, McpSignInRow } from './mcp-sign-ins';

/*
 * What every MCP server has, whichever way Argo reaches it (ADR-0065). The OAuth client this Server Device
 * registered is the Server's own business and stays there (#2622).
 */
const serverIdentity = mcpServerColumns.pick({
  id: true,
  name: true,
  createdAt: true,
}).shape;

// How Argo reaches it, and what each way needs: an endpoint to broker, or the command to run with its environment.
const httpsServer = {
  ...serverIdentity,
  kind: z.literal('https'),
  url: z.url(),
} as const;

/*
 * `env` names the environment variables the command is given; a value is never read back, because it lives in the OS
 * secret store (ADR-0051).
 */
const commandServer = {
  ...serverIdentity,
  kind: z.literal('command'),
  command: z.string().min(1),
  args: z.array(z.string()),
  env: z.array(z.string()),
} as const;

/*
 * One MCP server, as a discriminated union of the two ways Argo reaches one. The kind decides which fields exist, so
 * no reader has to re-derive "an HTTPS server with a URL" or "a command with a command" and throw when it is not
 * (Prickles T1: model invalid states out of existence).
 */
export const McpServer = z.discriminatedUnion('kind', [
  z.strictObject(httpsServer),
  z.strictObject(commandServer),
]);

export type McpServer = z.infer<typeof McpServer>;

// One MCP server reached over HTTPS, and one started as a local command, where only that kind will do.
export type HttpsMcpServer = Extract<McpServer, { kind: 'https' }>;

export type CommandMcpServer = Extract<McpServer, { kind: 'command' }>;

// What Settings reads beside each server: its sign-ins, where it is enabled, and the last failure Argo could confirm.
const settingsReads = {
  signIns: z.array(McpSignInRow),
  projects: z.array(McpServerProject),
  failure: z.string().nullable(),
} as const;

export const McpServerRow = z.discriminatedUnion('kind', [
  z.strictObject({ ...httpsServer, ...settingsReads }),
  z.strictObject({ ...commandServer, ...settingsReads }),
]);

export type McpServerRow = z.infer<typeof McpServerRow>;

/*
 * What one Project reads beside each server: whether that Project enabled it, and which sign-in it selected. The
 * label travels with the server so the App draws the two together (#2619).
 */
const projectReads = {
  signIns: z.array(McpSignInRow),
  enabled: z.boolean(),
  signInId: z.string().nullable(),
  signInLabel: z.string().nullable(),
  failure: z.string().nullable(),
} as const;

export const McpProjectServer = z.discriminatedUnion('kind', [
  z.strictObject({ ...httpsServer, ...projectReads }),
  z.strictObject({ ...commandServer, ...projectReads }),
]);

export type McpProjectServer = z.infer<typeof McpProjectServer>;

/*
 * What the person types to add or change a server. It is looser than the server itself on purpose: a change names
 * the fields it changes, and `mcp.update` lays them over what is there. `requireServerDefinition` in
 * `operations/mcp-servers.ts` is the one place that reads such a definition and answers a server of one kind, or
 * refuses in the person's words.
 */
const ServerDefinition = z.strictObject({
  name: mcpServerColumns.shape.name,
  kind: mcpServerColumns.shape.kind,
  url: z.string().min(1).nullish(),
  command: z.string().min(1).nullish(),
  args: z.array(z.string()).optional(),
  env: z.array(z.string()).optional(),
});

export type McpServerDefinition = z.infer<typeof ServerDefinition>;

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
    params: ServerDefinition,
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
