import {
  maxMobileScreenImageLength,
  type ScreenCaptureAnswer,
} from '@repo/contracts/operations';
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { useConnectionState, useTRPCClient } from '#features/connection';
import { useServerConversationStatus } from '#features/conversation';
import { screenCapturer } from './screen-capturer';
import {
  screenShareQuery,
  screenShareStop,
  screenShareIdleMs,
  type ScreenShare,
} from './screen-share';

type Client = ReturnType<typeof useTRPCClient>;

const keep = (cache: QueryClient, share: ScreenShare): void => {
  cache.setQueryData(screenShareQuery.queryKey, () => share);
};

const shareOf = (cache: QueryClient): ScreenShare | null =>
  cache.getQueryData(screenShareQuery.queryKey) ?? null;

const tellServer = (client: Client, sessionId: string | null): void =>
  void client.screenSight.share.mutate({ sessionId }).catch(() => {
    console.error('Could not tell the Server about the Screen share.');
  });

// Ends this Device's Screen share: the capturer drops its frame and the Server stops asking.
function stopShare(cache: QueryClient, client: Client): void {
  if (!shareOf(cache)) return;
  screenCapturer?.stop();
  cache.setQueryData(screenShareQuery.queryKey, null);
  tellServer(client, null);
}

/*
 * The newest frame of the running Screen share, as the answer to a capture request; null when nothing is shared, so
 * the App answers as it did before. Asking counts as use, so the share does not stop as idle.
 */
export async function sharedFrame(
  cache: QueryClient,
): Promise<ScreenCaptureAnswer | null> {
  const share = shareOf(cache);

  if (!share || !screenCapturer) return null;
  keep(cache, {
    ...share,
    lastAskedAt: Date.now(),
  });

  const data = await screenCapturer.frame().catch(() => null);

  if (!data)
    return {
      status: 'not_available',
      reason: 'The shared screen has no picture yet. Try again in a moment.',
    };

  if (data.length > maxMobileScreenImageLength)
    return {
      status: 'not_available',
      reason: 'The shared screen’s picture exceeded the size limit.',
    };

  return {
    status: 'captured',
    image: { mimeType: 'image/jpeg', data },
    source: 'shared_screen',
  };
}

export interface ScreenShareControls {
  // Whether this Device can share its screen at all: iOS 27 and later, Android, and the Mac desktop App.
  offered: boolean;
  // Whether this Device shares its screen with this Session now.
  sharing: boolean;
  // Asks the system's consent, then shares; nothing happens when the person declines.
  start: () => void;
  stop: () => void;
}

// What the Composer's plus menu offers a Session: share this Device's screen with it, or stop.
export function useScreenShare(sessionId: string): ScreenShareControls {
  const cache = useQueryClient();
  const client = useTRPCClient();
  const share = useQuery(screenShareQuery).data;
  const conversation = useServerConversationStatus().conversation;

  const start = async (): Promise<void> => {
    if (!screenCapturer) return;
    stopShare(cache, client);

    if (!(await screenCapturer.start())) return;
    keep(cache, {
      sessionId,
      inConversation: conversation?.sessionId === sessionId,
      lastAskedAt: Date.now(),
    });
    tellServer(client, sessionId);
  };

  return {
    offered: screenCapturer !== null,
    sharing: share?.sessionId === sessionId,
    start: () => void start(),
    stop: () => stopShare(cache, client),
  };
}

// Stops the share when the system ends it, its Conversation ends, or no frame was asked for a while; and tells a reconnected Server again.
export function useScreenShareRules(): void {
  const cache = useQueryClient();
  const client = useTRPCClient();
  const share = useQuery(screenShareQuery).data;
  const conversation = useServerConversationStatus().conversation;
  const connection = useConnectionState();

  useEffect(
    () => screenCapturer?.onStopped(() => stopShare(cache, client)),
    [cache, client],
  );

  useEffect(() => {
    if (!share) return;

    if (screenShareStop(share, Date.now(), conversation?.sessionId ?? null))
      return stopShare(cache, client);

    const timer = setTimeout(
      () => stopShare(cache, client),
      share.lastAskedAt + screenShareIdleMs - Date.now(),
    );

    return (): void => clearTimeout(timer);
  }, [share, conversation?.sessionId, cache, client]);

  // The Server forgets a share when the Connection closes.
  const sharedWith = share?.sessionId ?? null;

  useEffect(() => {
    if (connection === 'open' && sharedWith) tellServer(client, sharedWith);
  }, [connection, sharedWith, client]);
}
