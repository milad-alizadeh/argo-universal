import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTRPC } from '#features/connection';
import type { SessionCalloutProps } from '../types/session-callout';

/*
 * The trust callout for a folder the Agent refused. Trust saves it on the Server, then opens the Session again;
 * Don't Trust keeps the callout, which then only offers Trust.
 */
export function useFolderTrust(
  openAgain: () => void,
): (path: string) => SessionCalloutProps {
  const trpc = useTRPC();
  const [declined, setDeclined] = useState(false);

  const trust = useMutation(
    trpc.agents.trustCursorFolder.mutationOptions({
      onSuccess: () => {
        setDeclined(false);
        openAgain();
      },
    }),
  );

  useErrorToast(
    trust.error
      ? { title: 'Could not trust the folder', message: trust.error.message }
      : undefined,
  );

  return (path) => ({
    kind: 'trust',
    path,
    pending: trust.isPending,
    declined,
    onTrust: () => trust.mutate({ path }),
    onDecline: () => setDeclined(true),
  });
}
