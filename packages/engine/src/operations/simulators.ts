import type { simulatorOperations } from '@repo/contracts/operations';
import type { Runs } from '../runs';
import type { Simulators } from '../simulators';
import type { OperationImplementations } from './operations';

type SimulatorImplementations = Pick<
  OperationImplementations,
  keyof typeof simulatorOperations
>;

// An Agent drives the device by these; a person's touch from the App goes through the App's own procedures and takes input first.
export function createSimulatorOperations({
  runs,
  simulators,
}: {
  runs: Runs;
  simulators: Simulators;
}): SimulatorImplementations {
  return {
    'simulator.status': ({ sessionId }) =>
      simulators.status(runs.sessions.checkout(sessionId)),
    'simulator.tap': ({ sessionId, x, y }) =>
      simulators.tap(runs.sessions.checkout(sessionId), { x, y }, 'agent'),
    'simulator.swipe': ({ sessionId, ...swipe }) =>
      simulators.swipe(runs.sessions.checkout(sessionId), swipe, 'agent'),
  };
}
