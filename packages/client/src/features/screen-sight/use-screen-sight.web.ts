import type {
  ScreenCaptureAnswer,
  ScreenRequester,
} from '@repo/contracts/operations';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useEffect } from 'react';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';
import { loadScreenSightEnabled, tellDesktop } from './screen-sight-preference';
import { sharedFrame, useScreenShareRules } from './use-screen-share';

const bridge = (): Window['argo'] => globalThis.window?.argo;

// Only the desktop App's preload makes this a desktop App; the browser has no capture path.
const isDesktopApp = (): boolean =>
  typeof bridge()?.links?.onOpen === 'function';

// The desktop App takes its own picture, through its preload; a page without one cannot capture.
const screenBridge = (): NonNullable<Window['argo']>['screen'] =>
  bridge()?.screen;

const capture = (): Promise<ScreenCaptureAnswer> =>
  screenBridge()?.capture() ??
  Promise.resolve({
    status: 'not_available',
    reason: 'This App has no way to capture the screen.',
  });

/*
 * Takes one capture and answers the request with it: the running Screen share's newest frame, else the desktop App's
 * own picture, which it refuses itself unless this Device turned screen sight on.
 */
function useAnswer(): (
  requestId: string,
  requester: ScreenRequester,
) => Promise<void> {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const { mutate } = useMutation(trpc.screenSight.answer.mutationOptions());

  return async (requestId, requester) =>
    mutate({
      requestId,
      answer: (await sharedFrame(cache, requester)) ?? (await capture()),
    });
}

/*
 * The desktop App answers the Server's requests for a picture of the screen (ADR-0064): it takes one capture for each,
 * and its main process refuses it unless this Device turned screen sight on.
 */
export function useScreenSight(): void {
  const trpc = useTRPC();
  const answer = useAnswer();
  useScreenShareRules();

  // The desktop App starts off; it hears this Device's saved setting as soon as the App is up.
  useEffect(() => {
    if (isDesktopApp()) void loadScreenSightEnabled().then(tellDesktop);
  }, []);

  const subscription = useSubscription({
    ...trpc.screenSight.requests.subscriptionOptions(),
    enabled: isDesktopApp(),
    onData: (event) =>
      event.type === 'capture' && void answer(event.requestId, event.requester),
  });

  useResubscribeOnReconnect(subscription);
}
