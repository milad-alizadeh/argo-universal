import { emptyPromptQueue } from '@repo/contracts';
import { AcpSessionLifetime } from './acp/acp-lifetime';
import { BackgroundWork } from './background-work';
import { initialSessionData } from './initial-session-data';
import {
  initialAcpState,
  initialAdmissionState,
  initialTurnState,
} from './initial-session-state';
import {
  storageFailingEvent,
  type SessionContext,
  type SessionEvent,
  type SessionMachineInput,
} from './session-context';
import { createShells, readShellRecords } from './shells';
import { WorkflowRecorder } from './workflows';

const shellCallbacks = (
  send: (event: SessionEvent) => void,
): Parameters<typeof createShells>[1] => ({
  changed: (shell): void => send({ type: 'agent.shellChanged', shell }),
  failed: (error): void => {
    console.error('Shell storage failed', error);
    send({ type: storageFailingEvent });
  },
});

type ShellState = Pick<
  SessionContext,
  'acpLifetime' | 'shellRuntime' | 'shells' | 'backgroundWork'
>;

// Workflow storage failing stops the Session's storage as a Shell's does.
const workflowRecorder = (
  input: SessionMachineInput,
  send: (event: SessionEvent) => void,
): WorkflowRecorder =>
  new WorkflowRecorder({
    sessionId: input.sessionId,
    database: input.database,
    writer: input.writer,
    now: input.now,
    failed: (error): void => {
      console.error('Workflow storage failed', error);
      send({ type: storageFailingEvent });
    },
  });

const initialShellState = (
  input: SessionMachineInput,
  shellRuntime: ReturnType<typeof createShells>,
  send: (event: SessionEvent) => void,
): ShellState => ({
  acpLifetime: new AcpSessionLifetime(input.acp, input.createId, {
    shells: shellRuntime,
    workflows: workflowRecorder(input, send),
    background: new BackgroundWork({
      changed: (ids): void =>
        send({ type: 'agent.backgroundWorkChanged', ids }),
    }),
  }),
  shellRuntime,
  shells: readShellRecords(input.database, input.sessionId),
  backgroundWork: [],
});

// The initial Session has no Turn or requests; its stored Shells report changes and storage failures.
export const initialSessionContext = (
  input: SessionMachineInput,
  send: (event: SessionEvent) => void,
): SessionContext => {
  const shellRuntime = createShells(input, shellCallbacks(send));

  return {
    input,
    ...initialQueueState(),
    ...initialSessionData(input),
    ...initialTurnState(),
    ...initialAdmissionState(input),
    ...initialShellState(input, shellRuntime, send),
    ...initialAcpState(input),
  };
};

type InitialQueueState = Pick<
  SessionContext,
  | 'promptQueue'
  | 'queueSteering'
  | 'queueHolds'
  | 'queueCommitted'
  | 'dispatchingQueueId'
  | 'queueHoldConnections'
>;

function initialQueueState(): InitialQueueState {
  return {
    promptQueue: emptyPromptQueue(),
    queueHolds: {},
    queueSteering: null,
    queueHoldConnections: {},
    queueCommitted: Promise.resolve(),
    dispatchingQueueId: null,
  };
}
