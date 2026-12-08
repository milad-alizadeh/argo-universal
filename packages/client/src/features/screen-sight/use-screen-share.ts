import {
  maxMobileScreenImageLength,
  maxScreenShareEndDetail,
  type ScreenCaptureAnswer,
  type ScreenRequester,
  type ScreenShareEnd,
} from '@repo/contracts/operations';
import { showToast } from '@repo/kit/primitives/overlays/toast';
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useConnectionState, useTRPCClient } from '#features/connection';
import { useServerConversationStatus } from '#features/conversation';
import { screenCapturer } from './screen-capturer';
import {
  screenShareEnd,
  screenShareQuery,
  screenShareIdleMs,
  type ScreenShare,
} from './screen-share';

type Client = ReturnType<typeof useTRPCClient>;

// The system could not ask; a Cancel in its own prompt needs no word from Argo.
const notShared = {
  tone: 'danger',
  title: 'Screen not shared',
  message: 'The screen could not be shared. Try again.',
} as const;

const keep = (cache: QueryClient, share: ScreenShare): void => {
  cache.setQueryData(screenShareQuery.queryKey, () => share);
};

const shareOf = (cache: QueryClient): ScreenShare | null =>
  cache.getQueryData(screenShareQuery.queryKey) ?? null;

const tellServer = (
  client: Client,
  sessionId: string | null,
  ended?: ScreenShareEnd,
): void =>
  void client.screenSight.share
    .mutate(ended ? { sessionId, ended } : { sessionId })
    .catch(() => {
      console.error('Could not tell the Server about the Screen share.');
    });

/*
 * Ends this Device's Screen share: the capturer drops its frame and the Server stops asking. The Server tells the
 * Session's Feed and Agent why, unless the person stopped it.
 */
function stopShare(
  cache: QueryClient,
  client: Client,
  ended: ScreenShareEnd,
): void {
  if (!shareOf(cache)) return;
  screenCapturer?.stop();
  cache.setQueryData(screenShareQuery.queryKey, null);
  tellServer(client, null, ended);
}

// The system ended the share; its words, when it gave any, fit what the Server keeps.
const systemEnd = (detail?: string): ScreenShareEnd =>
  detail
    ? { cause: 'system', detail: detail.slice(0, maxScreenShareEndDetail) }
    : { cause: 'system' };

// Only the Session the person shared with sees the share; anyone else is answered as if nothing were shared.
const sharedWith = (share: ScreenShare, requester: ScreenRequester): boolean =>
  requester.kind !== 'person' && requester.sessionId === share.sessionId;

/*
 * The newest frame of the running Screen share, as the answer to its own Session's capture request; null when nothing
 * is shared with that Session, so the App answers as it did before. Asking counts as use, so the share does not stop as
 * idle.
 */
export async function sharedFrame(
  cache: QueryClient,
  requester: ScreenRequester,
): Promise<ScreenCaptureAnswer | null> {
  const share = shareOf(cache);

  if (!share || !screenCapturer || !sharedWith(share, requester)) return null;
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

interface ScreenShareControls {
  // Whether this Device can share its screen at all: iOS 27 and later, Android, and the Mac desktop App.
  offered: boolean;
  // Whether this Device shares its screen with this Session now.
  sharing: boolean;
  // Whether this Device shares its screen with any Session.
  active: boolean;
  // Asks the system's consent, then shares; nothing happens when the person declines.
  start: () => void;
  stop: () => void;
}

// What a Composer offers: share this Device's screen with its Session, if it has one, or stop a running share.
function useScreenShare(sessionId?: string): ScreenShareControls {
  const cache = useQueryClient();
  const client = useTRPCClient();
  const share = useQuery(screenShareQuery).data;
  const conversation = useServerConversationStatus().conversation;
  const talking = useRef(conversation?.sessionId);
  const asking = useRef(false);

  useEffect(() => {
    talking.current = conversation?.sessionId;
  }, [conversation?.sessionId]);

  // One consent prompt at a time; a declined prompt leaves any running share as it was.
  const start = async (): Promise<void> => {
    if (!screenCapturer || !sessionId || asking.current) return;
    asking.current = true;

    const started = await screenCapturer.start().finally(() => {
      asking.current = false;
    });

    if (started === 'failed') return showToast(notShared);

    if (started === 'declined') return;
    keep(cache, {
      sessionId,
      inConversation: talking.current === sessionId,
      lastAskedAt: Date.now(),
    });
    tellServer(client, sessionId);
  };

  return {
    offered: screenCapturer !== null,
    sharing: sessionId !== undefined && share?.sessionId === sessionId,
    active: Boolean(share),
    start: () => void start(),
    stop: () => stopShare(cache, client, { cause: 'person' }),
  };
}

// Stops the share when the system ends it, its Conversation ends, or no frame was asked for a while; and tells a reconnected Server again.
export function useScreenShareRules(): void {
  const cache = useQueryClient();
  const client = useTRPCClient();
  const share = useQuery(screenShareQuery).data;
  const talking = useServerConversationStatus().conversation?.sessionId;
  const connection = useConnectionState();
  const ended = useConversationEnd(share, talking);

  useEffect(
    () =>
      screenCapturer?.onStopped((detail) =>
        stopShare(cache, client, systemEnd(detail)),
      ),
    [cache, client],
  );

  useEffect(() => {
    if (!share) return;

    const end = screenShareEnd(share, Date.now(), ended);

    if (end) return stopShare(cache, client, end);

    const timer = setTimeout(
      () => stopShare(cache, client, { cause: 'idle' }),
      share.lastAskedAt + screenShareIdleMs - Date.now(),
    );

    return (): void => clearTimeout(timer);
  }, [share, ended, cache, client]);

  // The Server forgets a share when the Connection closes.
  const sharedWith = share?.sessionId ?? null;

  useEffect(() => {
    if (connection === 'open' && sharedWith) tellServer(client, sharedWith);
  }, [connection, sharedWith, client]);
}

/*
 * Whether the Conversation a share started in has ended: its Session was seen talking and no longer is. A status still
 * loading reads as no Conversation, so a share is never stopped before its Conversation was seen.
 */
function useConversationEnd(
  share: ScreenShare | null | undefined,
  talking: string | undefined,
): boolean {
  const sharedIn = share?.inConversation ? share.sessionId : undefined;
  const [seen, setSeen] = useState<string>();
  // React's own pattern for keeping what an earlier render saw: set while rendering, never in an effect.
  const next = sharedIn === undefined || talking === sharedIn ? sharedIn : seen;

  if (next !== seen) setSeen(next);

  return sharedIn !== undefined && seen === sharedIn && talking !== sharedIn;
}

export interface ComposerShare {
  sharing: boolean;
  active: boolean;
  onStart?: () => void;
  onStop: () => void;
}

// The Composer's Screen share: absent where this Device cannot share; on a page with no Session, it only shows and stops.
export function useComposerScreenShare(
  sessionId?: string,
): ComposerShare | undefined {
  const { offered, sharing, active, start, stop } = useScreenShare(sessionId);

  if (!offered) return undefined;

  return {
    sharing,
    active,
    onStart: sessionId ? start : undefined,
    onStop: stop,
  };
}
