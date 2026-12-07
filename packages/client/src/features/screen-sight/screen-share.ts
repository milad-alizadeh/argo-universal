import { queryOptions } from '@tanstack/react-query';

// After five minutes with no frame asked for, a Screen share stops by itself.
export const screenShareIdleMs = 300_000;

/*
 * This Device's running Screen share: the Session it was shared with, whether a Conversation with that Session ran
 * when it started (its end then stops the share), and when a frame was last asked for. Null when nothing is shared.
 */
export interface ScreenShare {
  sessionId: string;
  inConversation: boolean;
  lastAskedAt: number;
}

export const screenShareQuery = queryOptions<ScreenShare | null>({
  queryKey: ['screen-share'],
  queryFn: () => null,
  initialData: null,
  staleTime: Infinity,
  gcTime: Infinity,
  networkMode: 'always',
});

export type ScreenShareStop = 'idle' | 'conversation-ended';

// Why a running share must stop now, or null while it may go on.
export function screenShareStop(
  share: ScreenShare,
  now: number,
  conversationSessionId: string | null,
): ScreenShareStop | null {
  if (now - share.lastAskedAt >= screenShareIdleMs) return 'idle';

  if (share.inConversation && conversationSessionId !== share.sessionId)
    return 'conversation-ended';

  return null;
}
