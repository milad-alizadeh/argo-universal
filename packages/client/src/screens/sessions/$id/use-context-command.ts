import {
  type ErrorToast,
  useErrorToast,
} from '@repo/kit/primitives/overlays/toast';
import { useMutation } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';
import type { SessionCommands } from './use-session-commands';

const contextActionFailed: ErrorToast = {
  title: "Couldn't change context",
  message: 'Check the Connection, then try again.',
};

// Send the Agent its advertised /compact or run Argo’s Clear Operation. Both leave the draft intact.
export function useContextCommand({
  sessionId,
  resumeAfterCommand,
}: {
  sessionId: string;
  resumeAfterCommand: () => void;
}): SessionCommands['contextCommand'] {
  const trpc = useTRPC();

  const compact = useMutation(
    trpc.session.submit.mutationOptions({ onSuccess: resumeAfterCommand }),
  );

  const clear = useMutation(
    trpc.session.clear.mutationOptions({ onSuccess: resumeAfterCommand }),
  );

  useErrorToast(
    compact.isError || clear.isError ? contextActionFailed : undefined,
  );

  return (name) => {
    if (compact.isPending || clear.isPending) return;

    if (name === 'clear') clear.mutate({ sessionId });
    else
      compact.mutate({
        sessionId,
        prompt: [{ type: 'text', text: '/compact' }],
      });
  };
}
