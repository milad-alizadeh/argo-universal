import type { ModelFixture } from '@repo/vitest/model-test';
import { readError } from './server-machine-data.mocks';
import {
  countsChangedEvent,
  exitReason,
  machine,
  quitDoneEvent,
  quitErrorEvent,
  retryServerEvent,
  runningAddress,
  spawnedAt,
  staleAddress,
  startedAddress,
  supervisorExitedEvent,
  supervisorSpawnedEvent,
} from './server-machine.mocks';

export { readError } from './server-machine-data.mocks';

export const readAddressDoneEvent = 'xstate.done.actor.readAddress';

export const readAddressErrorEvent = 'xstate.error.actor.readAddress';

export const checkRunningDoneEvent = 'xstate.done.actor.checkRunning';

export const readStoredDoneEvent = 'xstate.done.actor.readStored';

export const readStoredErrorEvent = 'xstate.error.actor.readStored';

// Done and error events of invoked actors are not in the machine's event type, but the model drives them. Its delayed transitions need no fixture.
export const fixtures = [
  ...[runningAddress, null, startedAddress, staleAddress].map(
    (output) =>
      ({
        type: readAddressDoneEvent,
        output,
        actorId: 'readAddress',
      }) as const,
  ),
  {
    type: readAddressErrorEvent,
    error: readError,
    actorId: 'readAddress',
  },
  ...[true, false].map(
    (output) =>
      ({
        type: checkRunningDoneEvent,
        output,
        actorId: 'checkRunning',
      }) as const,
  ),
  ...[true, false].map(
    (output) =>
      ({
        type: readStoredDoneEvent,
        output,
        actorId: 'readStored',
      }) as const,
  ),
  { type: readStoredErrorEvent, error: readError, actorId: 'readStored' },
  { type: supervisorSpawnedEvent, pid: startedAddress.pid, at: spawnedAt },
  { type: supervisorExitedEvent, reason: exitReason },
  { type: retryServerEvent },
  { type: 'app.quit' },
  {
    type: countsChangedEvent,
    counts: { running: 2, attention: 1, scheduledAttention: 0 },
  },
  {
    type: countsChangedEvent,
    counts: { running: 0, attention: 0, scheduledAttention: 0 },
  },
  {
    type: countsChangedEvent,
    counts: { running: 0, attention: 3, scheduledAttention: 0 },
  },
  { type: 'keepRunning.changed', enabled: true },
  { type: 'keepRunning.changed', enabled: false },
  { type: 'counts.disconnected' },
  { type: 'counts.released' },
  { type: quitDoneEvent, actorId: 'askQuit', output: true },
  { type: quitDoneEvent, actorId: 'askQuit', output: false },
  {
    type: quitErrorEvent,
    actorId: 'askQuit',
    error: readError,
  },
] satisfies ModelFixture<typeof machine>[];

export type ServerEvent = (typeof fixtures)[number];
