import { z } from 'zod';
import { mcpSignInColumns } from '../columns';
import { productName } from '../product-identity';

/*
 * The MCP sign-in of one managed server: the account every Session on this Server reaches it as (ADR-0065). Its
 * Secret lives in the OS secret store under Core's own namespace and is never answered back (ADR-0051), so this shape
 * says a sign-in exists and whose it is, never what it holds.
 *
 * `accountName` is what the vendor itself answered, and is null when it named nobody: `label`, the person's own name
 * for a pasted token, is never offered in its place. `connected` is whether Argo may still use it, so a disconnected
 * sign-in stays visible with the account it was.
 */
export const McpSignInRow = z.strictObject({
  ...mcpSignInColumns.omit({ disconnectedAt: true }).shape,
  connected: z.boolean(),
});

export type McpSignInRow = z.infer<typeof McpSignInRow>;

/*
 * What the vendor said when Argo asked it to revoke a sign-in's tokens. Deleting them here is certain and comes
 * first; only `confirmed` may be told to the person as the vendor's own revocation (ADR-0065).
 */
export const McpRevocation = z.enum([
  'confirmed',
  'unconfirmed',
  'unsupported',
]);

export type McpRevocation = z.infer<typeof McpRevocation>;

export const McpDisconnected = z.strictObject({
  serverId: z.string(),
  signIn: McpSignInRow,
  revocation: McpRevocation,
});

export type McpDisconnected = z.infer<typeof McpDisconnected>;

const personOnly = 'person-only';

const mcpWords = ['mcp', 'server', 'sign-in'] as const;

export const mcpSignInOperations = {
  'mcp.addSignIn': {
    id: 'mcp.addSignIn',
    label: 'Add an MCP sign-in',
    icon: 'mcp',
    description: `Sign in to an MCP server with a pasted token, in place of the sign-in it had. ${productName} keeps the token in this computer's secret store, and Sessions in every Project use it.`,
    params: z.strictObject({
      serverId: z.string().min(1),
      label: z.string().min(1),
      token: z.string().min(1),
    }),
    result: McpSignInRow,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'token', 'paste', 'settings'],
  },
  'mcp.disconnectSignIn': {
    id: 'mcp.disconnectSignIn',
    label: 'Disconnect an MCP sign-in',
    icon: 'mcp',
    description: `Disconnect an MCP sign-in, which blocks new calls to its server from every Session at once. ${productName} deletes the token it kept, asks the provider to revoke it, and says whether the provider confirmed that.`,
    // The sign-in is named as well as its server, so a list read before an account changed cannot end the new one.
    params: z.strictObject({
      serverId: z.string().min(1),
      signInId: z.string().min(1),
    }),
    result: McpDisconnected,
    tier: 'act',
    policy: personOnly,
    keywords: [...mcpWords, 'disconnect', 'revoke', 'token'],
  },
} as const;
