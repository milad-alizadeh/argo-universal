import { randomUUID } from 'node:crypto';
import type { McpSignIn } from '@repo/contracts/operations';
import type { Database } from '@repo/db';
import {
  AddMcpSignInJob,
  readGrantedMcpServer,
  RemoveMcpSignInJob,
  requireLabelledMcpSignIn,
  requireMcpServer,
  requireMcpSignIn,
  SelectMcpSignInJob,
  writeMcpJob,
  type SignInReplacement,
} from '../mcp';
import type { OperationImplementations, OperationsDeps } from './operations';

type McpSignInImplementations = Pick<
  OperationImplementations,
  | 'mcp.addSignIn'
  | 'mcp.selectSignIn'
  | 'mcp.listSignInProjects'
  | 'mcp.disconnectSignIn'
  | 'mcp.removeSignIn'
>;

export function createMcpSignInOperations(
  deps: OperationsDeps,
): McpSignInImplementations {
  return { ...signInOperations(deps), ...revocationOperations(deps) };
}

type SignInOperations = Pick<
  McpSignInImplementations,
  'mcp.addSignIn' | 'mcp.selectSignIn'
>;

function signInOperations({
  mcpServers,
  databaseWriter,
  database,
}: OperationsDeps): SignInOperations {
  return {
    /*
     * The token goes to the OS secret store, never a column and never an answer (ADR-0051), and the sign-in starts
     * with no Project: a Project selects it explicitly (ADR-0065).
     */
    'mcp.addSignIn': async ({ serverId, label, token }) => {
      const id = randomUUID();
      requireMcpServer(database, serverId);
      await mcpServers.keepPastedToken(id, token);
      await writeMcpJob(
        databaseWriter,
        new AddMcpSignInJob({ id, serverId, label }),
      );

      return requireMcpSignIn(database, serverId, id);
    },
    /*
     * Which identity a Project already works as, and nothing more: enabling a server is its own explicit action
     * (#2618), so a Project that never enabled it is refused rather than granted access by naming a sign-in.
     */
    'mcp.selectSignIn': async ({ projectId, serverId, ...named }) => {
      const signIn = chosen(database, serverId, named);
      requireEnabledMcpServer(database, projectId, serverId);

      await writeMcpJob(
        databaseWriter,
        new SelectMcpSignInJob({ projectId, serverId }, signIn.id),
      );

      mcpServers.forget(serverId);

      return {
        projectId,
        serverId,
        signInId: signIn.id,
        signInLabel: signIn.label,
      };
    },
  };
}

type McpRevocations = Pick<
  McpSignInImplementations,
  'mcp.listSignInProjects' | 'mcp.disconnectSignIn' | 'mcp.removeSignIn'
>;

// Disconnecting and removing a sign-in: what the person does when an identity should reach the server no more.
function revocationOperations({
  mcpServers,
  databaseWriter,
  database,
}: OperationsDeps): McpRevocations {
  return {
    'mcp.listSignInProjects': async ({ serverId, signInId }) => {
      requireMcpSignIn(database, serverId, signInId);

      return mcpServers.signInProjects(serverId, signInId);
    },
    /*
     * The token leaves the OS secret store and every connection it was opened under is dropped, so the next call
     * under that identity is refused. The sign-in itself stays, and so does each Project's selection of it: a
     * disconnected sign-in is visible rather than silently replaced, and Argo tells the provider nothing, so it
     * claims no revocation the provider has not confirmed (ADR-0065).
     */
    'mcp.disconnectSignIn': async ({ serverId, signInId }) => {
      requireMcpSignIn(database, serverId, signInId);
      await mcpServers.forgetSignIns([signInId]);
      mcpServers.forget(serverId);

      return mcpServers.signIns(serverId);
    },
    /*
     * A sign-in goes only once every Project that selected it has named the one it uses instead: Argo never falls
     * back to another identity, so an unnamed Project is refused rather than left to pick one (ADR-0065).
     */
    'mcp.removeSignIn': async ({ serverId, signInId, replacements }) => {
      requireMcpSignIn(database, serverId, signInId);

      const moves = requireReplacements(
        { database, mcpServers },
        { serverId, signInId },
        replacements,
      );

      await writeMcpJob(
        databaseWriter,
        new RemoveMcpSignInJob({ id: signInId, serverId }, moves),
      );

      await mcpServers.forgetSignIns([signInId]);
      mcpServers.forget(serverId);

      return mcpServers.signIns(serverId);
    },
  };
}

type Removal = { serverId: string; signInId: string };

/*
 * Every affected Project, with the replacement it named. A Project left unnamed is refused by name, and so is a
 * replacement that is not this server's, is the sign-in that is going, or belongs to a Project that is not using it.
 */
function requireReplacements(
  { database, mcpServers }: Pick<OperationsDeps, 'database' | 'mcpServers'>,
  { serverId, signInId }: Removal,
  replacements: readonly SignInReplacement[],
): SignInReplacement[] {
  const affected = mcpServers.signInProjects(serverId, signInId);

  const named = new Map(
    replacements.map(({ projectId, signInId: chosen }) => [projectId, chosen]),
  );

  const unanswered = affected.filter(({ projectId }) => !named.has(projectId));

  if (unanswered.length > 0)
    throw new Error(
      `${unanswered
        .map(({ projectName }) => projectName)
        .join(', ')} must select another sign-in before this one is removed.`,
    );

  for (const [projectId, chosen] of named) {
    if (!affected.some((project) => project.projectId === projectId))
      throw new Error(
        `Project ${projectId} does not use the sign-in being removed.`,
      );

    if (chosen === signInId)
      throw new Error(
        'The replacement cannot be the sign-in that is being removed.',
      );

    requireMcpSignIn(database, serverId, chosen);
  }

  return [...named].map(([projectId, chosen]) => ({
    projectId,
    signInId: chosen,
  }));
}

/*
 * The Project is working on this server already, which is what a change of identity changes. A Project that has not
 * enabled it is told to enable it, by name, rather than finding the server granted to it as a side effect (#2618).
 */
function requireEnabledMcpServer(
  database: Database,
  projectId: string,
  serverId: string,
): void {
  if (readGrantedMcpServer(database, projectId, serverId)) return;

  throw new Error(
    `This Project has not enabled MCP server ${requireMcpServer(database, serverId).name}; enable it before selecting a sign-in.`,
  );
}

type NamedSignIn = { signInId?: string; label?: string };

function chosen(
  database: Database,
  serverId: string,
  { signInId, label }: NamedSignIn,
): McpSignIn {
  if (signInId !== undefined && label !== undefined)
    throw new Error('Name the sign-in by its id or by its label, not both.');

  if (signInId !== undefined)
    return requireMcpSignIn(database, serverId, signInId);

  if (label !== undefined)
    return requireLabelledMcpSignIn(database, serverId, label);

  throw new Error('Name the sign-in to select, by its id or by its label.');
}
