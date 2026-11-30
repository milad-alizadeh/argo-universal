import type { Conversation, ConversationStatus } from '@repo/contracts';
import type {
  ConversationConnection,
  ConversationMutes,
} from '../types/conversation-connection';

type Reopen = (sessionId: string, mutes: ConversationMutes) => void;

type Ended = ConversationStatus['ended'];

type Recovery = { call: Conversation; mutes: ConversationMutes };

function canReopen(call: Conversation, ended: Ended): boolean {
  if (!ended) return true;

  return (
    ended.conversationId === call.conversationId &&
    (ended.reason === 'app-disconnected' || ended.reason === 'engine-stopped')
  );
}

function takeRecovery(
  connection: ConversationConnection,
  call: Conversation | undefined,
  ended: Ended,
): Recovery | undefined {
  if (
    call &&
    call.conversationId === connection.conversationId() &&
    canReopen(call, ended)
  )
    return { call, mutes: connection.mutes() };

  return undefined;
}

/*
 * A Connection that comes back within the Server's grace period keeps its peer. If the Server lost the call, only
 * the App that carried it can place a new one. Starting it in the same Session briefs it from the Session's Feed.
 */
export function followConversation(
  connection: ConversationConnection,
): (status: ConversationStatus, reopen?: Reopen, online?: boolean) => void {
  let previous: Conversation | null | undefined;
  let pending: Recovery | undefined;

  function release(ended: Ended): void {
    if (previous !== null) {
      pending = takeRecovery(connection, previous, ended);
      previous = null;
      connection.close();
    }

    if (pending && !canReopen(pending.call, ended)) pending = undefined;
  }

  function tryReopen(
    status: ConversationStatus,
    reopen: Reopen | undefined,
  ): void {
    if (!pending) return;

    const { call, mutes } = pending;

    pending = undefined;

    if (status.enabled) reopen?.(call.sessionId, mutes);
  }

  return (status, reopen, online = true) => {
    const { conversation, ended } = status;
    connection.setSound(status);

    if (conversation) {
      previous = conversation;
      pending = undefined;

      return;
    }

    release(ended);

    // The stopping Engine may announce the end before closing its socket. Wait for the replacement Engine.
    if (online && ended?.reason !== 'engine-stopped') tryReopen(status, reopen);
  };
}
