import type { SessionActorRef } from '../sessions';
import type { NotificationFact } from './facts';

export type InputNotification = Omit<
  Extract<NotificationFact, { kind: 'input_requested' }>,
  'sessionId' | 'title'
>;

export function pendingNotificationInputs(
  session: SessionActorRef,
): InputNotification[] {
  const {
    permissionQueue: [permission],
    elicitationQueue: [elicitation],
    activeTurnId: turnId,
  } = session.getSnapshot().context;

  const requests: InputNotification[] = [];

  // Each queue's first request can be reviewed in the Feed independently.
  if (permission)
    requests.push({
      kind: 'input_requested',
      requestKind: permission.plan ? 'plan' : 'permission',
      requestId: permission.requestId,
      turnId,
    });

  if (elicitation)
    requests.push({
      kind: 'input_requested',
      requestKind: 'elicitation',
      requestId: elicitation.requestId,
      turnId,
    });

  return requests;
}

export const inputRequestKey = ({
  requestId,
  requestKind,
  turnId,
}: InputNotification): string =>
  JSON.stringify([requestKind, requestId, turnId]);
