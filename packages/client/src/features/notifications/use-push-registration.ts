import { useMutation } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { useEffect } from 'react';
import { useConnectionState, useTRPC } from '#features/connection';
import { useServerScope } from '#lib/product/server-scope';
import { useDeviceNotifications } from './device-notifications';
import { useServerBadge } from './session-badge';

const firstBackoffMs = 500;

const permanentCodes = new Set([
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
]);

export function usePushRegistration(): void {
  const delivery = useDeviceNotifications()?.delivery;
  const token = delivery?.kind === 'push' ? delivery.token : undefined;
  const badgeEnabled = useServerBadge();
  const state = useConnectionState();
  const { id } = useServerScope();
  const trpc = useTRPC();

  const { mutate } = useMutation(
    trpc.notifications.setPushRegistration.mutationOptions({
      scope: { id: `push-registration:${id}` },
      networkMode: 'always',
      retry: (attempt, error) =>
        attempt < 2 &&
        !(
          error instanceof TRPCClientError &&
          permanentCodes.has(error.data?.code)
        ),
      retryDelay: (attempt) => firstBackoffMs * 2 ** attempt,
    }),
  );

  useEffect(() => {
    if (token !== undefined && state === 'open')
      mutate({ token, badgeEnabled });
  }, [badgeEnabled, mutate, state, token]);
}
