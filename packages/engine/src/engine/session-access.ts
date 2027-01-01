import type { Database } from '@repo/db';
import { writeLog } from '@repo/machine-log';
import { readAgentAccess } from '../agent-access';
import {
  createAcpResources,
  type SessionProcessAccess,
  type UsageLimitsStorage,
} from '../agents';
import { ManagedMcpServers, McpSecrets } from '../mcp';
import {
  argoToolsGraceMs,
  SessionTokens,
  sessionLaunchPolicy,
} from '../operations';
import { osSecretStore } from '../plugins';
import { readTodoList } from '../todo-list';
import type { EngineInput, EngineContext } from './setup.machine';

type AccessServices = Pick<
  EngineContext,
  'acpResources' | 'sessionTokens' | 'mcpServers'
>;

export function sessionAccessServices(
  input: Pick<
    EngineInput,
    | 'acp'
    | 'home'
    | 'cliEntry'
    | 'argoToolsGraceMs'
    | 'mcpNetwork'
    | 'secretStore'
  >,
  database: () => Database,
  write: UsageLimitsStorage['write'],
): AccessServices {
  const sessionTokens = tokensFor(input);

  const mcpServers = new ManagedMcpServers(
    database,
    new McpSecrets(input.secretStore ?? osSecretStore),
    {
      ...input.mcpNetwork,
      log: (line): void => writeLog({ home: input.home, label: 'mcp', line }),
    },
  );

  const sessionAccess =
    input.acp?.sessionAccess ??
    managedPolicy({ input, tokens: sessionTokens, database, mcpServers });

  return {
    sessionTokens,
    mcpServers,
    acpResources: createAcpResources({
      ...input.acp,
      sessionAccess,
      managedMcp: mcpServers.entries,
      runtimeDirectory: input.home,
      usageStorage: { database, write },
    }),
  };
}

type ManagedPolicy = {
  input: Pick<EngineInput, 'home' | 'cliEntry'>;
  tokens: SessionTokens;
  database: () => Database;
  mcpServers: ManagedMcpServers;
};

const tokensFor = (
  input: Pick<EngineInput, 'argoToolsGraceMs'>,
): SessionTokens =>
  new SessionTokens({
    now: Date.now,
    argoToolsGraceMs: input.argoToolsGraceMs ?? argoToolsGraceMs,
  });

/*
 * Agent access governs Argo's own tools (ADR-0065), so while this Server has a managed MCP server to broker, every
 * Session still gets a private connection with it off: a broker proves its own Session with its own token, which a
 * connection shared by several Sessions of the same Agent and Project cannot carry. Those Sessions give up
 * connection sharing; `withoutArgoTools` keeps Argo's MCP server, CLI and token out of them.
 */
function managedPolicy({
  input,
  tokens,
  database,
  mcpServers,
}: ManagedPolicy): NonNullable<
  NonNullable<EngineInput['acp']>['sessionAccess']
> {
  const launch = sessionLaunchPolicy(input.home, tokens, input.cliEntry);

  // Every setting is read as the Session opens, so a change reaches the next Session.
  return (sessionId, projectId) => {
    const argoTools = readAgentAccess(database()).enabled;

    const brokers = mcpServers.brokers();

    if (!argoTools && !brokers) return;

    const access = launch(sessionId, projectId);

    if (!access) return;

    return endingWithMcp(
      argoTools
        ? withTodoList(access, readTodoList(database()).enabled)
        : withoutArgoTools(access),
      sessionId,
      mcpServers,
    );
  };
}

/*
 * Both halves of a Session's MCP access end with the Session, and `resource-policy.ts` releases the grant at that one
 * moment — when the private connection retires or its opening is withdrawn. `releaseSession` stops its local MCP
 * processes with their process groups (ADR-0065) and forgets the sign-in each of its servers was opened under, so its
 * next opening records the identities it is given then (#2621).
 */
const endingWithMcp = (
  access: SessionProcessAccess,
  sessionId: string,
  mcpServers: ManagedMcpServers,
): SessionProcessAccess => ({
  ...access,
  release: () => {
    access.release();
    mcpServers.releaseSession(sessionId, access.brokerToken);
  },
});

const withTodoList = (
  access: SessionProcessAccess,
  todoList: boolean,
): SessionProcessAccess => ({
  ...access,
  environment: { ...access.environment, todoList },
});

const withoutArgoTools = ({
  argoTools: _argoTools,
  ...access
}: SessionProcessAccess): SessionProcessAccess => ({
  ...access,
  argoAccess: false,
});
