import { useMutation } from '@tanstack/react-query';
import { useTRPC } from '#features/connection';
import type { SessionSimulator } from '#features/sessions';

// What the person types goes to the device's keyboard; typing takes input like a tap does.
export function useDeviceTyping(
  sessionId: string,
  inputReady: boolean,
): Pick<SessionSimulator, 'onType'> & { error: { message: string } | null } {
  const type = useMutation(useTRPC().simulator.type.mutationOptions());
  const { mutate: typeText } = type;

  return {
    onType: (text) => {
      if (inputReady) typeText({ sessionId, text });
    },
    error: type.error,
  };
}
