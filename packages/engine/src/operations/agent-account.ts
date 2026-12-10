import type { OperationImplementations, OperationsDeps } from './operations';

export function createAgentAccountOperations(
  deps: OperationsDeps,
): Pick<
  OperationImplementations,
  'agent.getAccount' | 'agent.signInWithAnotherAccount' | 'agent.signOut'
> {
  const accounts = (): ReturnType<
    OperationsDeps['sessionConnections']['acpResources']
  >['accounts'] => deps.sessionConnections.acpResources().accounts;

  return {
    'agent.getAccount': ({ agent }) => accounts().read(agent),
    'agent.signInWithAnotherAccount': async ({ agent }) => {
      await deps.installedAgents.prepareAnotherAccount(agent);
      deps.dropAgentConnections(agent);

      return accounts().switched(agent);
    },
    'agent.signOut': ({ agent }) => accounts().signOut(agent),
  };
}
