import type { OperationImplementations, OperationsDeps } from './operations';

export function createAgentAccountOperations(
  deps: OperationsDeps,
): Pick<OperationImplementations, 'agent.getAccount' | 'agent.signOut'> {
  const accounts = (): ReturnType<
    OperationsDeps['sessionConnections']['acpResources']
  >['accounts'] => deps.sessionConnections.acpResources().accounts;

  return {
    'agent.getAccount': ({ agent }) => accounts().read(agent),
    'agent.signOut': ({ agent }) => accounts().signOut(agent),
  };
}
