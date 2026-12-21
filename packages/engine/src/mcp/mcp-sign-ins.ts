import type { McpSignIn } from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import { mcpSignIn } from '@repo/db/schema';
import { and, asc, eq } from 'drizzle-orm';
import type { StorageTransaction, WriterJob } from '../storage';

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
