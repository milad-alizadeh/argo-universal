import type { SimulatorStatus } from '@repo/contracts';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { skipToken, useMutation } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useState } from 'react';
import {
  useResubscribeOnReconnect,
  useTRPC,
  useTRPCClient,
} from '#features/connection';
import {
  SimulatorScreen,
  type SessionSimulator,
  type SimulatorScreenProps,
} from '#features/sessions';

// Until the Server answers, nothing in the Checkout can open in a Simulator, so no toggle shows.
const unavailable: SimulatorStatus = {
  available: false,
  devices: [],
  selected: null,
  build: null,
  phase: null,
  control: 'agent',
};

function useSimulatorStatus(sessionId: string, active: boolean): SimulatorStatus {
  const trpc = useTRPC();

  const [snapshot, setSnapshot] = useState<{
    sessionId: string;
    status: SimulatorStatus;
  }>();

  const stream = useSubscription(
    trpc.simulator.watch.subscriptionOptions(
      active ? { sessionId } : skipToken,
      { onData: (status) => setSnapshot({ sessionId, status }) },
    ),
  );

  useResubscribeOnReconnect(stream);

  return snapshot?.sessionId === sessionId ? snapshot.status : unavailable;
}

// The picture of the open device: its frames from the Server's stream, and the person's touches back.
function useScreen(sessionId: string): SessionSimulator['renderScreen'] {
  const client = useTRPCClient();

  const listen = useCallback(
    (receive: SimulatorScreenProps['listen'] extends (r: infer R) => unknown ? R : never) => {
      const subscription = client.simulator.frames.subscribe(
        { sessionId },
        { onData: receive },
      );

      return (): void => subscription.unsubscribe();
    },
    [client, sessionId],
  );

  return () => (
    <SimulatorScreen
      listen={listen}
      onTap={({ x, y }) => void client.simulator.touch.mutate({ sessionId, x, y })}
      onSwipe={(from, to, durationMs) =>
        void client.simulator.flick.mutate({ sessionId, from, to, durationMs })
      }
    />
  );
}

/*
 * The Checkout's Simulator. It watches the Server while the Session is shown. The page supplies `onOpenTerminal`, since it
 * holds the panels a Run's Terminal opens in.
 */
export function useSessionSimulator(
  sessionId: string,
  active: boolean,
): SessionSimulator {
  const trpc = useTRPC();
  const status = useSimulatorStatus(sessionId, active);
  const select = useMutation(trpc.simulator.select.mutationOptions());
  const shutdown = useMutation(trpc.simulator.shutdown.mutationOptions());
  const takeControl = useMutation(trpc.simulator.takeControl.mutationOptions());
  const handBack = useMutation(trpc.simulator.handBack.mutationOptions());

  const message = [select, shutdown, takeControl, handBack].find(
    (mutation) => mutation.error,
  )?.error?.message;

  useErrorToast(message ? { title: 'Simulator', message } : undefined);

  return {
    status,
    onSelect: (udid) => select.mutate({ sessionId, udid }),
    onOpen: () => select.mutate({ sessionId }),
    onShutdown: (udid) => shutdown.mutate({ sessionId, udid }),
    onTakeControl: () => takeControl.mutate({ sessionId }),
    onHandBack: () => handBack.mutate({ sessionId }),
    onReconnect: () => status.selected && select.mutate({ sessionId, udid: status.selected }),
    onOpenTerminal: () => {},
    renderScreen: useScreen(sessionId),
  };
}
