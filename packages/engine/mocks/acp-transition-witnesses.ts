import { pathStates, type Sent } from '@repo/vitest/model-audit';
import { getNextSnapshot, type EventFromLogic } from 'xstate';
import { sessionMachine } from '../src/sessions';
import { moveTransitionWitnesses } from './acp-move-witnesses';
import { queueTransitionWitnesses } from './acp-queue-witnesses';
import type {
  AcpModelSnapshot,
  createAcpSessionModel,
} from './acp-session-model';
import { commands, elicitationWitness, title } from './acp-witness-events';

type SessionEvent = EventFromLogic<typeof sessionMachine>;

type Paths = ReturnType<typeof createAcpSessionModel>['paths'];

function stateFor(
  states: AcpModelSnapshot[],
  matches: (state: AcpModelSnapshot) => boolean,
): AcpModelSnapshot {
  const state = states.find(matches);

  if (!state) throw new Error('The model did not reach the required state');

  return state;
}

function nativePermission(state: AcpModelSnapshot): SessionEvent {
  return {
    type: 'session.permissionRequested',
    turnId: state.context.activeTurnId ?? 'ended-turn',
    request: {
      requestId: 'native-model-request',
      toolCallId: 'model-tool',
      title: 'Model operation',
      operation: { id: 'session.archive', description: 'Archive', input: '{}' },
      options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
    },
  };
}

const hooked: SessionEvent = {
  type: 'session.permissionHooked',
  requestId: 'model-request',
  answer: { optionId: 'model-allow' },
};

function creationReceipt(state: AcpModelSnapshot): SessionEvent {
  return {
    type: 'session.creationSettled',
    receipt: {
      status: 'accepted',
      start: { sessionId: state.context.sessionId },
    },
  };
}

function creationWitnesses(states: AcpModelSnapshot[]): Sent[] {
  const state = stateFor(
    states,
    (item) => item.matches('creating') && item.context.input.kind === 'new',
  );

  return [
    { state, event: creationReceipt(state) },
    { state, event: hooked },
  ];
}

function openingWitnesses(states: AcpModelSnapshot[]): Sent[] {
  const state = stateFor(states, (item) =>
    item.matches({ open: { acp: 'opening' } }),
  );

  return [
    { state, event: commands },
    { state, event: title },
  ];
}

const answerNative: SessionEvent = {
  type: 'session.answerPermission',
  requestId: 'native-model-request',
  optionId: 'allow',
};

// An Agent sets its checklist through its Operation, which the paths never send.
const todos: SessionEvent = { type: 'session.setTodos', todos: [] };

function isWorking(state: AcpModelSnapshot): boolean {
  return (
    state.matches({ open: { acp: { activeTurn: 'working' } } }) &&
    state.context.activeTurnId !== null &&
    state.context.permissionQueue.length === 0
  );
}

function permissionWitnesses(states: AcpModelSnapshot[]): Sent[] {
  const state = stateFor(states, isWorking);

  const permission = nativePermission(state);

  const requested = getNextSnapshot(sessionMachine, state, permission);

  return [
    { state, event: hooked },
    { state, event: permission },
    { state: requested, event: answerNative },
    { state, event: todos },
    elicitationWitness(state),
  ];
}

function cancellationWitnesses(states: AcpModelSnapshot[]): Sent[] {
  const state = stateFor(states, (item) =>
    item.matches({ open: { acp: { activeTurn: 'cancelling' } } }),
  );

  return [
    { state, event: nativePermission(state) },
    { state, event: { type: 'session.cancel' } },
    { state, event: { type: 'session.serverStopping' } },
    { state, event: commands },
    { state, event: title },
  ];
}

function closingStates(states: AcpModelSnapshot[]): AcpModelSnapshot[] {
  return [
    stateFor(states, (item) => item.matches({ open: { acp: 'closing' } })),
    stateFor(states, (item) => item.matches({ open: { acp: 'archiving' } })),
    stateFor(states, (item) => item.matches({ open: { acp: 'flushing' } })),
    stateFor(states, (item) => item.matches('archived')),
  ];
}

function closeWitnesses(states: AcpModelSnapshot[]): Sent[] {
  return closingStates(states).map((state) => ({
    state,
    event: { type: 'session.close' },
  }));
}

export function extraTransitionWitnesses(
  paths: Paths,
  initial: AcpModelSnapshot,
): Sent[] {
  const states = pathStates(paths);

  return [
    { state: initial, event: suggestion },
    { state: initial, event: backgroundWorkChanged },
    ...creationWitnesses(states),
    ...openingWitnesses(states),
    ...permissionWitnesses(states),
    ...cancellationWitnesses(states),
    ...closeWitnesses(states),
    ...queueTransitionWitnesses(initial),
    ...moveTransitionWitnesses(initial),
  ];
}

// The Agent's async task updates reach the Session through BackgroundWork, which the paths never drive.
const backgroundWorkChanged: SessionEvent = {
  type: 'agent.backgroundWorkChanged',
  working: true,
};

const suggestion: SessionEvent = {
  type: 'acp.suggestion',
  suggestion: { turnId: 'ended-turn', text: null },
};
