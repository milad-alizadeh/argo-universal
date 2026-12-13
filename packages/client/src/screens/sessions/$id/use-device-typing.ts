import { useMutation } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';
import type { SessionSimulator } from '#features/sessions';

// What the person types goes to the device's keyboard, and Home to its Home button; each takes input like a tap does.
export function useDeviceTyping(
  sessionId: string,
  inputReady: boolean,
): Pick<SessionSimulator, 'onType' | 'onHome'> & {
  error: { message: string } | null;
} {
  const trpc = useTRPC();
  const type = useMutation(trpc.simulator.type.mutationOptions());
  const home = useMutation(trpc.simulator.home.mutationOptions());
  const { mutate: typeText } = type;
  const { mutate: pressHome } = home;

  return {
    onType: (text) => {
      if (inputReady) typeText({ sessionId, text });
    },
    onHome: () => {
      if (inputReady) pressHome({ sessionId });
    },
    error: type.error ?? home.error,
  };
}
