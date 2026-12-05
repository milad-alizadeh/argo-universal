import { TRPCClientError } from '@trpc/client';
import { useEffect, useRef } from 'react';
import { useConnectionState, useTRPCClient } from '#features/connection';

const attempts = 3;

const firstBackoffMs = 500;

export function usePushRegistration(
  token: string | null | undefined,
  badgeEnabled: boolean,
): void {
  const client = useTRPCClient();
  const state = useConnectionState();
  const writes = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (token === undefined || state !== 'open') return;

    let current = true;

    const register = async (): Promise<void> => {
      try {
        const registration = token ? { token, badgeEnabled } : { token };

        await client.notifications.setPushRegistration.mutate(registration);
      } catch (error) {
        // A Server with the older strict input still accepts the token for alerts.
        if (
          !(
            token &&
            error instanceof TRPCClientError &&
            error.data?.code === 'BAD_REQUEST'
          )
        )
          throw error;

        if (current)
          await client.notifications.setPushRegistration.mutate({ token });
      }
    };

    writes.current = writes.current.then(async () => {
      for (let attempt = 0; current && attempt < attempts; attempt++) {
        try {
          await register();

          return;
        } catch {
          // The Connection or the registration may have changed while retrying.
          await new Promise<void>((resolve) =>
            setTimeout(resolve, firstBackoffMs * 2 ** attempt),
          );
        }
      }
    });

    return (): void => {
      current = false;
    };
  }, [badgeEnabled, client, state, token]);
}
