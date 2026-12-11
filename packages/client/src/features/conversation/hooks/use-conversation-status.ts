import {
  defaultConversationOptions,
  type ConversationStatus,
  type ConversationUpdate,
} from '@repo/contracts';
import {
  type QueryClient,
  skipToken,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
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

interface SubscriptionPool {
  tokens: Set<symbol>;
  listeners: Set<() => void>;
}

const updatePools = new WeakMap<QueryClient, Map<string, SubscriptionPool>>();

function poolFor(cache: QueryClient, serverId: string): SubscriptionPool {
  let byServer = updatePools.get(cache);

  if (!byServer) {
    byServer = new Map();
    updatePools.set(cache, byServer);
  }

  let pool = byServer.get(serverId);

  if (!pool) {
    pool = { tokens: new Set(), listeners: new Set() };
    byServer.set(serverId, pool);
  }

  return pool;
}

// Ensures only one `conversation.updates` WebSocket subscription opens per Server even when multiple screens read status.
function useConversationUpdateOwner(
  cache: QueryClient,
  serverId: string,
): boolean {
  const token = useMemo(() => Symbol('conversation-updates'), []);
  const pool = useMemo(() => poolFor(cache, serverId), [cache, serverId]);

  const subscribe = useMemo(
    () =>
      (notify: () => void): (() => void) => {
        pool.tokens.add(token);
        pool.listeners.add(notify);

        for (const listener of pool.listeners) listener();

        return (): void => {
          pool.tokens.delete(token);
          pool.listeners.delete(notify);

          for (const listener of pool.listeners) listener();
        };
      },
    [pool, token],
  );

  const isOwner = (): boolean => pool.tokens.values().next().value === token;

  return useSyncExternalStore(subscribe, isOwner, () => false);
}

// Follow live data independently so a status query cannot delay or overwrite a stream update.
function useConversationUpdate(): ConversationUpdate | undefined {
  const trpc = useTRPC();
  const cache = useQueryClient();

  const ownsSubscription = useConversationUpdateOwner(
    cache,
    useServerScope().id,
  );

  const gate = useMemo(
    () => conversationUpdateGate(conversationPartOff('state')),
    [],
  );

  const options = trpc.conversation.updates.subscriptionOptions(undefined, {
    enabled: ownsSubscription,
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
        enabled:
          ownsSubscription && subscription.error?.data?.code === 'NOT_FOUND',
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
