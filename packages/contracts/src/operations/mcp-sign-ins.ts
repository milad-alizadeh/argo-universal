import { z } from 'zod';
import { mcpSignInColumns } from '../columns';
import { productName } from '../product-identity';

/*
 * One named MCP sign-in for a managed server (ADR-0065). Its Secret lives in the OS secret store under Core's own
 * namespace and is never answered back (ADR-0051), so this shape says a sign-in exists, never what it holds.
 */
export const McpSignIn = z.strictObject(mcpSignInColumns.shape);

export type McpSignIn = z.infer<typeof McpSignIn>;

/*
 * A sign-in as Settings and a Project read it: `connected` is whether Argo still keeps its token, so one the person
 * disconnected stays visible as the Project's selection and says it holds nothing (#2621).
 */
export const McpSignInRow = z.strictObject({
  ...McpSignIn.shape,
  connected: z.boolean(),
});

export type McpSignInRow = z.infer<typeof McpSignInRow>;

// A Project that has explicitly enabled a server, with the sign-in it selected.
export const McpServerProject = z.strictObject({
  projectId: z.string(),
  projectName: z.string(),
  signInId: z.string().nullable(),
  signInLabel: z.string().nullable(),
});

export type McpServerProject = z.infer<typeof McpServerProject>;

// What a change to one server's sign-ins answers: the sign-ins it has now, and which Project is on which.
export const McpServerSignIns = z.strictObject({
  serverId: z.string(),
  signIns: z.array(McpSignInRow),
  projects: z.array(McpServerProject),
});

export type McpServerSignIns = z.infer<typeof McpServerSignIns>;

// One Project's selection, so the App can draw the label it chose beside the server.
export const McpSignInChoice = z.strictObject({
  projectId: z.string(),
  serverId: z.string(),
  signInId: z.string(),
  signInLabel: z.string(),
});

export type McpSignInChoice = z.infer<typeof McpSignInChoice>;

// Naming the sole sign-in's label is how the person confirms it; an id names one of several.
const SignInChoice = z.strictObject({
  projectId: z.string().min(1),
  serverId: z.string().min(1),
  signInId: z.string().min(1).optional(),
  label: z.string().min(1).optional(),
});

const personOnly = 'person-only';

const mcpWords = ['mcp', 'server', 'sign-in'] as const;

// One named sign-in of one server, named together because a sign-in belongs to its server alone.
const SignInTarget = z.strictObject({
  serverId: z.string().min(1),
  signInId: z.string().min(1),
});

export const mcpSignInOperations = {
  'mcp.addSignIn': {
    id: 'mcp.addSignIn',
    label: 'Add an MCP sign-in',
    icon: 'mcp',
    description: `Add a named sign-in for an MCP server from a pasted token. ${productName} keeps the token in this computer's secret store and grants it to no Project.`,
    params: z.strictObject({
      serverId: z.string().min(1),
      label: z.string().min(1),
      token: z.string().min(1),
    }),
    result: McpSignIn,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'token', 'paste', 'settings'],
  },
  'mcp.selectSignIn': {
    id: 'mcp.selectSignIn',
    label: 'Select an MCP sign-in for a Project',
    icon: 'mcp',
    description:
      'Select which sign-in one Project uses for an MCP server. Name the sole sign-in by its label to confirm it.',
    params: SignInChoice,
    result: McpSignInChoice,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'select', 'project', 'identity'],
  },
  'mcp.listSignInProjects': {
    id: 'mcp.listSignInProjects',
    label: 'List the Projects an MCP sign-in is used by',
    icon: 'mcp',
    description:
      'List the Projects that selected one MCP sign-in, each of which must name a replacement before it is removed.',
    params: SignInTarget,
    result: z.array(McpServerProject),
    tier: 'read',
    policy: personOnly,
    keywords: [...mcpWords, 'project', 'identity', 'remove'],
  },
  'mcp.disconnectSignIn': {
    id: 'mcp.disconnectSignIn',
    label: 'Disconnect an MCP sign-in',
    icon: 'mcp',
    description: `Disconnect an MCP sign-in. ${productName} deletes the token it kept and blocks new calls under that identity at once; the Projects that selected it keep that selection, disconnected, and ${productName} reports no revocation by the provider that the provider has not confirmed.`,
    params: SignInTarget,
    result: McpServerSignIns,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'disconnect', 'revoke', 'token'],
  },
  'mcp.removeSignIn': {
    id: 'mcp.removeSignIn',
    label: 'Remove an MCP sign-in',
    icon: 'mcp',
    description:
      'Remove an MCP sign-in. Every Project that selected it must name the sign-in it uses instead; Projects on another sign-in keep working.',
    params: z.strictObject({
      ...SignInTarget.shape,
      replacements: z
        .array(
          z.strictObject({
            projectId: z.string().min(1),
            signInId: z.string().min(1),
          }),
        )
        .default([]),
    }),
    result: McpServerSignIns,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'remove', 'replace', 'identity'],
  },
} as const;
