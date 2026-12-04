import {
  sessionChangesSlotId,
  type SlotItems,
  type SlotContextOf,
  type SlotInputOf,
} from '@repo/contracts/plugins/wire';
import { usePageFocused } from '@repo/kit/use-shown-page';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';
import type { SessionPullRequest } from '#features/sessions';
import { sessionPullRequests } from '../utils/session-pull-requests';
import {
  itemsSlotEntry,
  readSlotItems,
  sentFor,
  type SentItems,
} from '../utils/slot-items';
import { useAppFocused } from './use-slot-items';
import { useSlotReader } from './use-slot-reader';

export type ChangesContext = SlotContextOf<typeof sessionChangesSlotId>;

const sessionChangesSlot = itemsSlotEntry(sessionChangesSlotId);

const minuteMs = 60_000,
  minutesKept = 30;

const changesKeptMs = minutesKept * minuteMs;

const inputOf = (
  session: ChangesContext | undefined,
): SlotInputOf<typeof sessionChangesSlotId> | undefined =>
  session && { slotId: sessionChangesSlotId, contexts: [session] };

interface SessionPullRequests {
  rows: SessionPullRequest[];
  canCreatePullRequest: boolean;
}

function hasAttachedPullRequest(sent: SentItems): boolean {
  const parsed = sessionChangesSlot.merged.safeParse(sent);

  if (!parsed.success) return false;

  return [...parsed.data.items, ...parsed.data.overflow].some(
    ({ item }) => item.pullRequest !== undefined,
  );
}

// Keep the last answer for this Session while the visible page follows fresh answers from the Server.
function useSessionChangesItems(
  session: ChangesContext | undefined,
): SlotItems | undefined {
  const cache = useQueryClient();
  const shown = usePageFocused();
  const focused = useAppFocused();

  const options = useTRPC().plugins.slotItems.subscriptionOptions(
    inputOf(session) ?? skipToken,
    {
      enabled: session !== undefined && shown && focused,
      onData: (items) => {
        if (session) cache.setQueryData(options.queryKey, items);
      },
    },
  );

  const subscription = useSubscription(options);

  const { data: items } = useQuery<SlotItems>({
    queryKey: options.queryKey,
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: changesKeptMs,
  });

  useResubscribeOnReconnect(subscription);

  return items;
}

export function useSessionPullRequests(
  session: ChangesContext | undefined,
): SessionPullRequests {
  const items = useSessionChangesItems(session);
  const reader = useSlotReader(sessionChangesSlotId);
  const sent = items && sentFor(items, session?.sessionId);

  return {
    rows: sessionPullRequests(readSlotItems(sessionChangesSlot, sent, reader)),
    canCreatePullRequest:
      session !== undefined &&
      items !== undefined &&
      !hasAttachedPullRequest(sent),
  };
}
