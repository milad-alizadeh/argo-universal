import type { Sent } from '@repo/vitest/model-audit';
import { sessionMachine } from '../src/sessions';
import { modelAcpMoved, modelAgentMessage } from './acp-model-request-events';
import type { AcpModelEvent, AcpModelSnapshot } from './acp-session-model';

// The paths never retire an Agent process, as only an account change does; these send each edge it opens.
function retiredState(
  initial: AcpModelSnapshot,
  acp: 'idle' | 'moving',
): AcpModelSnapshot {
  const lease = initial.context.acpLease;

  if (!lease) throw new Error('The initial Session has no lease');

  const state = sessionMachine.resolveState({
    value: { open: { acp } },
    context: {
      ...initial.context,
      vendorSessionId: lease.sessionId,
      acpLease: { ...lease, retired: () => true },
    },
  });

  Object.assign(state.children, initial.children);

  return state;
}

export function moveTransitionWitnesses(initial: AcpModelSnapshot): Sent[] {
  const lease = initial.context.acpLease;

  if (!lease) throw new Error('The initial Session has no lease');

  const idle = retiredState(initial, 'idle');
  const moving = retiredState(initial, 'moving');

  const prompt: AcpModelEvent = {
    type: 'session.prompt',
    turnId: 'model-turn',
    content: [{ type: 'text', text: 'Model prompt' }],
  };

  const failed: AcpModelEvent = {
    type: 'xstate.error.actor.moveAcp',
    actorId: 'moveAcp',
    error: new Error('move failed'),
  };

  return [
    { state: idle, event: { type: 'acp.retired' } },
    { state: moving, event: { type: 'session.close' } },
    { state: moving, event: prompt },
    { state: moving, event: modelAgentMessage(lease) },
    { state: moving, event: modelAcpMoved(initial, lease) },
    { state: moving, event: failed },
  ];
}
