import type { ScreenShareEnd } from '@repo/contracts/operations';
import { queryOptions } from '@tanstack/react-query';

// After five minutes with no frame asked for, a Screen share stops by itself.
export const screenShareIdleMs = 300_000;

/*
 * This Device's running Screen share: the Session it was shared with, whether a Conversation with that Session ran
 * when it started (its end then stops the share), and when a frame was last asked for. Null when nothing is shared.
 * It is this App's own state, kept in the query cache as the screen sight preference is, so every reader sees one value.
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

// Whether a running share has gone unused for the idle period, so it stops by itself.
export const screenShareStop = (share: ScreenShare, now: number): boolean =>
  now - share.lastAskedAt >= screenShareIdleMs;

// Why a running share stops by itself now, so the Server can tell its Session; null while it keeps running.
export const screenShareEnd = (
  share: ScreenShare,
  now: number,
  conversationEnded: boolean,
): ScreenShareEnd | null => {
  if (conversationEnded) return { cause: 'conversation' };

  return screenShareStop(share, now) ? { cause: 'idle' } : null;
};
