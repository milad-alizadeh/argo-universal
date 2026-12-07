import type { Conversation } from '@repo/contracts';
import { useEffect, useSyncExternalStore } from 'react';
import { placedConversation } from '../stores/placed-conversation';
import type { ConversationConnection } from '../types/conversation-connection';
import type { ConversationMoment } from '../utils/conversation-haptics';
import type { followConversation } from '../utils/follow-conversation';

export const unreachedFailure =
  'The voice could not connect from this network, which may block calls. Try another Wi-Fi network or mobile data.';

// Retrying from the same network would fail the same way, so the call ends with a Notice saying why.
export function useEndsUnreached({
  connection,
  serverId,
  follower,
  call,
  onUnreached,
  haptic,
}: {
  serverId: string;
  connection: Pick<
    ConversationConnection,
    'subscribe' | 'unreachedConversationId'
  >;
  follower: Pick<ReturnType<typeof followConversation>, 'hangUp'>;
  call: Conversation | null;
  onUnreached:
    | ((conversation: Conversation, failure: string) => void)
    | undefined;
  // Tells the person by feel that the call could not connect.
  haptic: (moment: ConversationMoment) => void;
}): void {
  const unreached = useSyncExternalStore(
    connection.subscribe,
    connection.unreachedConversationId,
    connection.unreachedConversationId,
  );

  useEffect(() => {
    if (!call || call.conversationId !== unreached) return;

    placedConversation.release(serverId, call.sessionId);
    follower.hangUp();
    haptic('failed');
    onUnreached?.(call, unreachedFailure);
  }, [follower, call, unreached, onUnreached, serverId, haptic]);
}
