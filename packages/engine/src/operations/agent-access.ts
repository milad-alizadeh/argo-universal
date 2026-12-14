import { project } from '@repo/db/schema';
import {
  installAgentInstructions,
  readAgentAccess,
  readOperationGrants,
  revokeOperationGrant,
  setAgentAccess,
} from '../agent-access';
import { readAutoCompact, setAutoCompact } from '../auto-compact';
import { readTodoList, setTodoList } from '../todo-list';
import type { OperationImplementations, OperationsDeps } from './operations';

type AgentAccessImplementations = Pick<
  OperationImplementations,
  | 'agent.getAccess'
  | 'agent.setAccess'
  | 'agent.installInstructions'
  | 'agent.getTodoList'
  | 'agent.setTodoList'
  | 'agent.getAutoCompact'
  | 'agent.setAutoCompact'
  | 'agent.listGrants'
  | 'agent.revokeGrant'
>;

export function createAgentAccessOperations(
  deps: OperationsDeps,
): AgentAccessImplementations {
  return {
    'agent.installInstructions': () =>
      installAgentInstructions(installationInput(deps)),
    'agent.getAccess': async () => readAgentAccess(deps.database),
    'agent.setAccess': ({ enabled }) =>
      setAgentAccess(deps.database, deps.databaseWriter, enabled),
    'agent.getTodoList': async () => readTodoList(deps.database),
    'agent.setTodoList': ({ enabled }) =>
      setTodoList(deps.database, deps.databaseWriter, enabled),
    'agent.getAutoCompact': async () => readAutoCompact(deps.database),
    'agent.setAutoCompact': (setting) =>
      setAutoCompact(deps.database, deps.databaseWriter, setting),
    'agent.listGrants': async () => readOperationGrants(deps.database),
    'agent.revokeGrant': (key) =>
      revokeOperationGrant(deps.databaseWriter, key),
  };
}

function installationInput(
  deps: OperationsDeps,
): Parameters<typeof installAgentInstructions>[0] {
  return {
    userHome: deps.userHome,
    projectPaths: deps.database
      .select({ path: project.path })
      .from(project)
      .all()
      .map(({ path }) => path),
  };
}
