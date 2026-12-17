import { createRunner } from './create-runner';
import { OperationInstructions } from './instructions';
import { Operations, type OperationsDeps } from './operations';
import { PairedServerRelay } from './paired-servers';
import { remoteFollowThroughPorts } from './remote-follow-through';
import { createOperationsRouter } from './router';
import { generatedOperations } from './router.gen';

export { ensureControlToken, tokensMatch } from './tokens';

export type { OperationsDeps } from './operations';

type OperationProcedures = ReturnType<typeof generatedOperations> & {
  operations: ReturnType<typeof createOperationsRouter>;
};

// Every Operation's procedures, by noun, and the token callers' operations router; the Engine mounts them.
export function createOperationProcedures(
  deps: OperationsDeps,
): OperationProcedures {
  const relay = new PairedServerRelay();
  const runner = createRunner(deps, relay);

  return {
    ...generatedOperations(runner),
    operations: createOperationsRouter({
      operations: new Operations(deps, runner),
      relay,
      runner,
      follow: remoteFollowThroughPorts(deps),
      instructions: new OperationInstructions(deps, deps.plugins.plugins),
    }),
  };
}

export { argoToolsGraceMs, SessionTokens } from './session-tokens';

export type { OperationWaitClock } from './work';

export { sessionLaunchPolicy } from './session-launch';
