import type { DelegatedInput } from '@repo/contracts';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';
import type { FeedDelegated } from '#features/feed';
import { sessionHref, useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';

// The input the Sessions this one started wait for, as Feed rows that open them.
export function useDelegatedAttention(sessionId: string): FeedDelegated[] {
  const navigate = useNavigate();
  const trpc = useTRPC();
  const openRequest = useDelegatedRequestLink(navigate);

  const stream = useSubscription(
    trpc.session.delegatedAttention.subscriptionOptions({ sessionId }),
  );

  useResubscribeOnReconnect(stream);

  return (stream.data?.requests ?? []).map((request): FeedDelegated => ({
    type: 'delegated',
    id: JSON.stringify([
      'delegated-request',
      request.sessionId,
      request.requestId,
    ]),
    sourceSessionId: request.sessionId,
    title: request.title,
    kind: request.kind,
    onOpen: () => openRequest(request),
  }));
}

function useDelegatedRequestLink(
  navigate: ReturnType<typeof useNavigate>,
): (request: DelegatedInput) => void {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { id: serverId } = useServerScope();

  const openRequest = useMutation({
    mutationFn: async ({
      sessionId: sourceId,
      requestId,
      kind,
    }: DelegatedInput) => {
      const snapshot = await queryClient.fetchQuery(
        trpc.session.get.queryOptions(
          { sessionId: sourceId },
          { staleTime: 0 },
        ),
      );

      const pending =
        kind === 'permission'
          ? snapshot.pendingPermission
          : snapshot.pendingElicitation;

      if (pending?.requestId !== requestId)
        throw new Error('This request is no longer pending.');
      navigate(sessionHref(sourceId, serverId));
    },
  });

  useErrorToast(
    openRequest.error
      ? {
          title: "Couldn't open the request",
          message: openRequest.error.message,
        }
      : undefined,
  );

  return openRequest.mutate;
}
