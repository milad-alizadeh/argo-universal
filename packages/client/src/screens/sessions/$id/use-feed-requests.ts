import { showToast } from '@repo/kit/primitives/overlays/toast';
import { RetainedPageVisibility } from '@repo/kit/use-shown-page';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { use, useEffect, useRef } from 'react';
import { permissionDetails, type useSessionFeed } from '#features/feed';
import {
  useSessionElicitation,
  useSessionPermission,
  useSessionPlanActions,
} from '#features/sessions';
import { notificationRequestKind } from './notification-request';
import type { SessionDetailViewSources } from './session-detail-view-props';

type FeedRequests = Pick<
  SessionDetailViewSources,
  'elicitation' | 'permission'
>;

type SessionFeed = ReturnType<typeof useSessionFeed>;

type PendingKey = 'pendingElicitation' | 'pendingPermission';

// The Agent's open request of one kind, and the Turn it asks in.
interface PendingRequest<Key extends PendingKey> {
  request: NonNullable<SessionFeed['snapshot']>[Key] | undefined;
  turnId: string | null | undefined;
}

const pending = <Key extends PendingKey>(
  feed: SessionFeed,
  key: Key,
): PendingRequest<Key> => ({
  request: feed.snapshot?.[key],
  turnId: feed.snapshot?.activeTurnId,
});

// The Agent's open Permission request and Elicitation, each answered through the Server.
export function useFeedRequests(
  sessionId: string,
  feed: SessionFeed,
): FeedRequests {
  const review = useNotificationReview(sessionId, feed);
  const elicitation = useSessionElicitation({
    sessionId,
    ...pending(feed, 'pendingElicitation'),
    resumeAfterCommand: feed.resumeAfterCommand,
  });
  const permission = usePermissionWithPlan(sessionId, feed);

  return {
    elicitation: review === 'permission' ? undefined : elicitation,
    permission: review === 'elicitation' ? undefined : permission,
  };
}

function useNotificationReview(
  sessionId: string,
  feed: SessionFeed,
): ReturnType<typeof notificationRequestKind> {
  const { id, request } = useLocalSearchParams<{
    id?: string;
    request?: string;
  }>();
  const focused = useIsFocused();
  const shown = use(RetainedPageVisibility);
  const input = id === sessionId && focused && shown ? request : undefined;
  const review = notificationRequestKind(feed.snapshot, input);
  const handled = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!input || !feed.ready || handled.current === input) return;
    handled.current = input;

    if (!review)
      showToast({
        title: 'This Input request is no longer pending',
        tone: 'danger',
      });
  }, [input, feed.ready, review]);

  return review;
}

// A request to leave plan mode can also save its plan or build it in a new Session.
function usePermissionWithPlan(
  sessionId: string,
  feed: SessionFeed,
): FeedRequests['permission'] {
  const permission = useSessionPermission({
    sessionId,
    ...pending(feed, 'pendingPermission'),
    resumeAfterCommand: feed.resumeAfterCommand,
  });

  const plan = useSessionPlanActions({ sessionId, snapshot: feed.snapshot });
  const details = permissionDetails(permission, feed.permissionToolCall);

  return permission && { ...permission, ...details, ...plan };
}
