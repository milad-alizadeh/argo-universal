import type { McpSignIn, McpSignInRow } from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import { mcpSignIn, projectMcpServer } from '@repo/db/schema';
import { and, asc, eq } from 'drizzle-orm';
import type { StorageTransaction, WriterJob } from '../storage';
import type { McpSecrets } from './mcp-secrets';

export function readMcpSignIns(
  database: Database,
  serverId: string,
): McpSignIn[] {
  return database
    .select()
    .from(mcpSignIn)
    .where(eq(mcpSignIn.serverId, serverId))
    .orderBy(asc(mcpSignIn.createdAt), asc(mcpSignIn.label))
    .all();
}

/*
 * The sign-ins as the App reads them: whether each still has a token kept for it, which is the difference a
 * disconnected sign-in shows while the Projects that selected it keep their selection (#2621).
 */
export const connectedSignIns = (
  secrets: McpSecrets,
  signIns: McpSignIn[],
): Promise<McpSignInRow[]> =>
  Promise.all(
    signIns.map(async (signIn) => ({
      ...signIn,
      connected: await secrets.kept(signIn.id),
    })),
  );

export function requireMcpSignIn(
  database: Database,
  serverId: string,
  signInId: string,
): McpSignIn {
  const found = database
    .select()
    .from(mcpSignIn)
    .where(and(eq(mcpSignIn.id, signInId), eq(mcpSignIn.serverId, serverId)))
    .get();

  if (found) return found;
  throw new Error(`MCP server ${serverId} has no sign-in ${signInId}`);
}

/*
 * Confirming the sign-in by its label, as the App does when a server has only one (#2619). An ambiguous label is
 * refused rather than guessed: Argo never falls back to another sign-in (ADR-0065).
 */
export function requireLabelledMcpSignIn(
  database: Database,
  serverId: string,
  label: string,
): McpSignIn {
  const matching = readMcpSignIns(database, serverId).filter(
    (signIn) => signIn.label === label,
  );

  const [found] = matching;

  if (!found) throw new Error(`No MCP sign-in is labelled ${label}`);

  if (matching.length > 1)
    throw new Error(
      `More than one MCP sign-in is labelled ${label}; name the one to use by its id.`,
    );

  return found;
}

export type McpSignInWrite = Pick<McpSignIn, 'id' | 'serverId' | 'label'> &
  Pick<Partial<McpSignIn>, 'identity'>;

// A pasted token is a `token` sign-in; `oauth` is #2622's.
export class AddMcpSignInJob implements WriterJob {
  public constructor(private readonly signIn: McpSignInWrite) {}
  public describe(): string {
    return 'add an MCP sign-in';
  }
  public commit(transaction: StorageTransaction): void {
    transaction
      .insert(mcpSignIn)
      .values({
        ...this.signIn,
        kind: 'token',
        identity: this.signIn.identity ?? null,
      })
      .run();
  }
}

/*
 * Removing a sign-in and re-selecting the Projects that used it is one write: no Session may call as a Project that
 * has lost its identity and not yet chosen the next one, and a Project on another sign-in is untouched (#2621).
 */
export class RemoveMcpSignInJob implements WriterJob {
  public constructor(
    private readonly signIn: Pick<McpSignIn, 'id' | 'serverId'>,
    private readonly replacements: readonly SignInReplacement[],
  ) {}
  public describe(): string {
    return 'remove an MCP sign-in';
  }
  public commit(transaction: StorageTransaction): void {
    for (const { projectId, signInId } of this.replacements)
      transaction
        .update(projectMcpServer)
        .set({ signInId })
        .where(
          and(
            eq(projectMcpServer.projectId, projectId),
            eq(projectMcpServer.serverId, this.signIn.serverId),
          ),
        )
        .run();

    transaction
      .delete(mcpSignIn)
      .where(
        and(
          eq(mcpSignIn.id, this.signIn.id),
          eq(mcpSignIn.serverId, this.signIn.serverId),
        ),
      )
      .run();
  }
}

export type SignInReplacement = { projectId: string; signInId: string };
