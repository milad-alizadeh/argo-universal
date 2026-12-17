import { storedOperationGrants } from '../agent-access';
import { startingDevice } from '../devices';
import { createImplementations } from './implementations';
import { OperationArchive } from './operation-archive';
import type { OperationsDeps } from './operations';
import type { PairedServerRelay } from './paired-servers';
import { OperationRunner } from './runner';
import { createRunStarts } from './runs';
import { SessionScope } from './session-scope';
import { createSimulatorInput } from './simulators';

// Every caller's one runner, reading Sessions through the Session directory.
export function createRunner(
  deps: OperationsDeps,
  relay: PairedServerRelay,
): OperationRunner {
  const { directory } = deps.sessions;

  return new OperationRunner(createImplementations(deps, relay), {
    relay,
    directory,
    appRunStarts: createRunStarts(deps, true),
    appSimulatorInput: createSimulatorInput(deps, 'person'),
    screenSight: deps.screenSight,
    startingDevice: (identity) => startingDevice(deps.database, identity),
    runningTurn: (sessionId) => deps.sessions.runningTurn(sessionId),
    recordForwardedFollowThrough: (server, starterTurnId) =>
      deps.sessions.recordForwardedFollowThrough(server, starterTurnId),
    requireClearTarget: (sessionId) =>
      deps.sessions.requireClearTarget(sessionId),
    listForOperation: (params) => deps.sessions.listForOperation(params),
    archive: new OperationArchive(deps.sessions.archives),
    scope: new SessionScope({
      directory,
      grants: storedOperationGrants(deps.database, deps.databaseWriter),
      canReadShell: (callerId, targetId) => {
        const caller = deps.runs.sessions.checkout(callerId);
        const target = deps.runs.sessions.checkout(targetId);

        return (
          caller.projectId === target.projectId &&
          caller.checkoutPath === target.checkoutPath
        );
      },
    }),
  });
}
