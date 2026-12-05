import { useEffect, useRef } from 'react';
import { useConnectionState, useTRPCClient } from '#features/connection';

const attempts = 3;

export function usePushRegistration(token: string | null | undefined): void {
  const client = useTRPCClient();
  const state = useConnectionState();
  const writes = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (token === undefined || state !== 'open') return;

    let current = true;
    writes.current = writes.current.then(async () => {
      for (let attempt = 0; current && attempt < attempts; attempt++) {
        try {
          await client.notifications.setPushRegistration.mutate({ token });
          return;
        } catch {
          // The Connection or the registration may have changed while retrying.
          await new Promise<void>((resolve) =>
            setTimeout(resolve, 500 * 2 ** attempt),
          );
        }
      }
    });

    return () => {
      current = false;
    };
  }, [client, state, token]);
}
