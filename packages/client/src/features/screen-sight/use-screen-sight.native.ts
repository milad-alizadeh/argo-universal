import {
  maxMobileScreenImageLength,
  type ScreenCaptureAnswer,
} from '@repo/contracts/operations';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { AppState } from 'react-native';
import {
  useResubscribeOnReconnect,
  useTRPC,
  useTRPCClient,
} from '#features/connection';
import { windowCapture } from './native-window-capture';
import { screenSightPreference } from './screen-sight-preference';

const off = { status: 'refused', reason: 'off' } as const;

const unavailable = {
  status: 'not_available',
  reason: 'Bring Argo to the foreground on the selected Device and try again.',
} as const;

async function capture(isEnabled: () => boolean): Promise<ScreenCaptureAnswer> {
  if (!isEnabled()) return off;

  if (AppState.currentState !== 'active') return unavailable;

  const data = await windowCapture?.capture().catch(() => null);

  if (!isEnabled()) return off;

  if (!data || AppState.currentState !== 'active') return unavailable;

  if (data.length > maxMobileScreenImageLength)
    return {
      status: 'not_available',
      reason: 'The selected App’s picture exceeded the size limit.',
    };

  return { status: 'captured', image: { mimeType: 'image/jpeg', data } };
}

export function useScreenSight(): void {
  const trpc = useTRPC();
  const client = useTRPCClient();
  const cache = useQueryClient();
  useQuery({ ...screenSightPreference, enabled: windowCapture !== null });

  const answer = async (requestId: string): Promise<void> => {
    const result = await capture(
      () => cache.getQueryData(screenSightPreference.queryKey) === true,
    );

    await client.screenSight.answer.mutate({ requestId, answer: result });
  };

  const subscription = useSubscription({
    ...trpc.screenSight.requests.subscriptionOptions(),
    enabled: windowCapture !== null,
    onData: (event) => {
      if (event.type === 'capture')
        void answer(event.requestId).catch(() => {
          console.error(
            'Could not answer the Server’s screen capture request.',
          );
        });
    },
  });

  useResubscribeOnReconnect(subscription);
}
