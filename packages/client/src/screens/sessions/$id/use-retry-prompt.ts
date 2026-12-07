import {
  type ErrorToast,
  useErrorToast,
} from '@repo/kit/primitives/overlays/toast';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTRPC } from '#features/connection';
import { useFollowUpSuggestionsPreference } from '#features/settings';
import type { SessionCommands } from './use-session-commands';

const retryFailed: ErrorToast = {
  title: "Couldn't retry",
  message: 'Check the Connection, then try again.',
};

type RetryCommands = Pick<SessionCommands, 'retryPrompt' | 'retriedTurnId'>;

// One Retry per stopped Turn: its prompt may wait in a paused queue, outside the Feed, so the stopped Turn stays last and would offer Retry again.
export function useRetryPrompt(
  sessionId: string,
  onSuccess: () => void,
): RetryCommands {
  const trpc = useTRPC();
  const { enabled } = useFollowUpSuggestionsPreference();
  const [retriedTurnId, setRetriedTurnId] = useState<string>();

  const retry = useMutation(
    trpc.session.submit.mutationOptions({
      onSuccess,
      onError: () => setRetriedTurnId(undefined),
    }),
  );

  useErrorToast(retry.isError ? retryFailed : undefined);

  return {
    retriedTurnId,
    retryPrompt: (prompt, turnId): void => {
      if (retry.isPending || turnId === retriedTurnId) return;
      setRetriedTurnId(turnId);
      retry.mutate({
        sessionId,
        prompt,
        followUpSuggestions: enabled === true,
      });
    },
  };
}
