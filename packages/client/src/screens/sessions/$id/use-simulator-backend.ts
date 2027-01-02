import { useMutation } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';
import type { SessionSimulator } from '#features/sessions';

type BackendChoice = Pick<SessionSimulator, 'onUseBackend'> & {
  error: { message: string } | null;
};

// Which Simulator Backend the Checkout uses. The watch brings the other one's status, so nothing here changes by itself.
export function useSimulatorBackend(sessionId: string): BackendChoice {
  const { mutate, error } = useMutation(
    useTRPC().simulator.useBackend.mutationOptions(),
  );

  return { onUseBackend: (backend) => mutate({ sessionId, backend }), error };
}
