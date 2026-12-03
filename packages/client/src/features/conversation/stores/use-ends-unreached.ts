import type { Conversation } from '@repo/contracts';
import { useEffect, useSyncExternalStore } from 'react';
import type { ConversationConnection } from '../types/conversation-connection';
import type { followConversation } from '../utils/follow-conversation';
import { placedConversation } from './placed-conversation';

export const unreachedFailure =
  'The voice could not connect from this network, which may block calls. Try another Wi-Fi network or mobile data.';

// Retrying from the same network would fail the same way, so the call ends with a Notice saying why.
export function useEndsUnreached({
  connection,
  follower,
  call,
  onUnreached,
}: {
  connection: ConversationConnection;
  follower: ReturnType<typeof followConversation>;
  call: Conversation | null;
  onUnreached:
    | ((conversation: Conversation, failure: string) => void)
    | undefined;
}): void {
  const unreached = useSyncExternalStore(
    connection.subscribe,
    connection.unreachedConversationId,
    connection.unreachedConversationId,
  );

  useEffect(() => {
    if (!call || call.conversationId !== unreached) return;

    placedConversation.release(call.sessionId);
    follower.hangUp();
    onUnreached?.(call, unreachedFailure);
  }, [follower, call, unreached, onUnreached]);
}
