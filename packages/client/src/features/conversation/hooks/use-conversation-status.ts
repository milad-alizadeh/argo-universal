import {
  defaultConversationOptions,
  type ConversationStatus,
  type ConversationUpdate,
} from '@repo/contracts';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useEffect, useMemo, useRef } from 'react';
import {
  useConnectionState,
  useResubscribeOnReconnect,
  useTRPC,
} from '#features/connection';
import { useServerScope } from '#lib/product/server-scope';
import { conversationPartOff } from '../../../lib/conversation-isolate';
import { conversationUpdateGate } from '../../../lib/conversation-isolate-parts';
import {
  usePlacedSession,
  withPlacedConversation,
} from '../stores/placed-conversation';

// What the status says until the Server has answered: no call, and nothing to offer.
const loadingStatus: ConversationStatus = {
  conversation: null,
  ended: null,
  partials: [],
  availability: { usable: false, reason: 'Loading' },
  enabled: false,
  volume: defaultConversationOptions.volume,
  microphoneGain: defaultConversationOptions.microphoneGain,
};

// When a replacement Engine reconnects after `engine-stopped`, clear any stale `engine-stopped` ending cached from the old Engine so recovery can proceed as soon as the new Engine answers.
function useClearEngineStoppedOnReconnect(
  updatesKey: readonly unknown[],
  statusKey: readonly unknown[],
): void {
  const cache = useQueryClient();
  const connectionState = useConnectionState();
  const previousState = useRef(connectionState);

  useEffect(() => {
    const reconnected =
      previousState.current !== 'open' && connectionState === 'open';

    previousState.current = connectionState;

    if (!reconnected) return;

    cache.setQueryData<ConversationUpdate | undefined>(updatesKey, (current) =>
      current?.ended?.reason === 'engine-stopped'
        ? { ...current, ended: null }
        : current,
    );

    cache.setQueryData<ConversationStatus | undefined>(statusKey, (current) =>
      current?.ended?.reason === 'engine-stopped'
        ? { ...current, ended: null }
        : current,
    );
  }, [cache, connectionState, statusKey, updatesKey]);
}

// Follow live data independently so a status query cannot delay or overwrite a stream update.
function useConversationUpdate(): ConversationUpdate | undefined {
  const trpc = useTRPC();
  const cache = useQueryClient();

  const gate = useMemo(
    () => conversationUpdateGate(conversationPartOff('state')),
    [],
  );

  const options = trpc.conversation.updates.subscriptionOptions(undefined, {
    onData: (update) => {
      const next = gate(update);

      if (next) cache.setQueryData(options.queryKey, next);
    },
  });

  const subscription = useSubscription(options);

  // Older Servers only have the original status stream.
  useResubscribeOnReconnect(
    useSubscription(
      trpc.conversation.watch.subscriptionOptions(undefined, {
        enabled: subscription.error?.data?.code === 'NOT_FOUND',
        onData: (status) => {
          cache.setQueryData(trpc.conversation.status.queryKey(), status);
        },
      }),
    ),
  );

  useResubscribeOnReconnect(subscription);
  useClearEngineStoppedOnReconnect(
    options.queryKey,
    trpc.conversation.status.queryKey(),
  );

  return useQuery<ConversationUpdate>({
    queryKey: options.queryKey,
    queryFn: skipToken,
  }).data;
}

// The Conversation's standing: read once, then followed from the Server on every Device, with a call this App is placing.
export function useServerConversationStatus(): ConversationStatus {
  const trpc = useTRPC();
  const read = useQuery(trpc.conversation.status.queryOptions());
  const update = useConversationUpdate();

  return useMemo(
    () => ({ ...loadingStatus, ...read.data, ...update }),
    [read.data, update],
  );
}

export function useConversationStatus(): ConversationStatus {
  const status = useServerConversationStatus();
  const placed = usePlacedSession(useServerScope().id);

  return useMemo(
    () => withPlacedConversation(status, placed),
    [status, placed],
  );
}
