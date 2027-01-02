import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { useMutation } from '@tanstack/react-query';
import { useCallback } from 'react';
import { failureMessage, useTRPC } from '#features/connection';

/*
 * Runs a command the person pressed Play on in an Agent's message. It is typed into the Terminal of
 * the Session's Checkout, and the Feed shows what it printed; the press is the only thing that
 * runs it.
 */
export function useRunCommand(sessionId: string): (command: string) => void {
  const trpc = useTRPC();

  const { mutate, error } = useMutation(trpc.terminal.run.mutationOptions());

  useErrorToast(
    error
      ? { title: 'Run command', message: failureMessage(error) }
      : undefined,
  );

  return useCallback(
    (command: string) => mutate({ sessionId, command }),
    [mutate, sessionId],
  );
}
