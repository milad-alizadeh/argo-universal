import type { SimulatorSkin, SimulatorStatus } from '@repo/contracts';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useRef, useState } from 'react';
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
  appRun: null,
  phase: null,
  control: 'agent',
};

function useSimulatorStatus(
  sessionId: string,
  active: boolean,
): SimulatorStatus {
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
function useScreen(
  sessionId: string,
  liveDevice: string | null,
): SessionSimulator['renderScreen'] {
  const client = useTRPCClient();
  const trpc = useTRPC();
  const tap = useMutation(trpc.simulator.tap.mutationOptions());
  const swipe = useMutation(trpc.simulator.swipe.mutationOptions());

  useSimulatorErrorToast([tap, swipe]);

  const listen = useCallback<SimulatorScreenProps['listen']>(
    (receive) => {
      if (!liveDevice) return (): void => {};

      const subscription = client.simulator.frames.subscribe(
        { sessionId },
        { onData: receive },
      );

      return (): void => subscription.unsubscribe();
    },
    [client, sessionId, liveDevice],
  );

  return () => (
    <SimulatorScreen
      listen={listen}
      onTap={({ x, y }) => tap.mutate({ sessionId, x, y })}
      onSwipe={(from, to, durationMs) =>
        swipe.mutate({ sessionId, from, to, durationMs })
      }
    />
  );
}

// The chrome never changes for a device, so it is read once. A failed read draws the plain frame.
function useSimulatorSkin(
  udid: string | undefined,
): SimulatorSkin | null | undefined {
  return useQuery(
    useTRPC().simulator.skin.queryOptions(udid ? { udid } : skipToken, {
      // A skin never changes; no skin is asked for again when the view next shows.
      staleTime: (query) => (query.state.data ? Infinity : 0),
      retry: false,
    }),
  ).data;
}

// The first failure of any Operation the Simulator view calls shows as a toast.
function useSimulatorErrorToast(
  mutations: readonly { error: { message: string } | null }[],
): void {
  const message = mutations.find((mutation) => mutation.error)?.error?.message;

  useErrorToast(message ? { title: 'Simulator', message } : undefined);
}

type SimulatorLaunch = Pick<
  SessionSimulator,
  'onSelect' | 'onOpen' | 'onPlay'
> & {
  select: { error: { message: string } | null };
  play: { error: { message: string } | null };
};

function useSimulatorLaunch(
  sessionId: string,
  status: SimulatorStatus,
): SimulatorLaunch {
  const select = useMutation(useTRPC().simulator.select.mutationOptions());

  const play = useMutation(useTRPC().simulator.play.mutationOptions());
  const openingFromRun = useRef(false);

  const udid = status.selected ?? undefined;

  return {
    select,
    play,
    onSelect: (device) => select.mutate({ sessionId, udid: device }),
    onOpen: () => {
      if (!openingFromRun.current) select.mutate({ sessionId });
    },
    onPlay: (runName) => {
      openingFromRun.current = true;
      play.mutate(
        {
          sessionId,
          udid,
          candidateId: status.appRuns?.find(({ name }) => name === runName)
            ?.candidateId,
        },
        {
          onSettled: () => {
            openingFromRun.current = false;
          },
        },
      );
    },
  };
}

/*
 * The Checkout's Simulator. It watches the Server while the Session is shown. The page supplies `onOpenTerminal`, since it
 * holds the panels a Run's Terminal opens in.
 */
export function useSessionSimulator(
  sessionId: string,
  active: boolean,
): SessionSimulator {
  const status = useSimulatorStatus(sessionId, active);
  const launch = useSimulatorLaunch(sessionId, status);

  const rebuild = useMutation(
    useTRPC().simulator.rebuildNative.mutationOptions(),
  );

  const shutdown = useMutation(useTRPC().simulator.shutdown.mutationOptions());

  const takeControl = useMutation(
    useTRPC().simulator.takeControl.mutationOptions(),
  );

  const handBack = useMutation(useTRPC().simulator.handBack.mutationOptions());

  useSimulatorErrorToast([
    launch.select,
    launch.play,
    rebuild,
    shutdown,
    takeControl,
    handBack,
  ]);

  const udid = status.selected ?? undefined;

  return {
    status,
    skin: useSimulatorSkin(udid),
    onOpen: launch.onOpen,
    onPlay: launch.onPlay,
    onSelect: launch.onSelect,
    onRebuildNative:
      status.build === 'metro'
        ? () => rebuild.mutate({ sessionId })
        : undefined,
    onShutdown: (device) => shutdown.mutate({ sessionId, udid: device }),
    onTakeControl: () => takeControl.mutate({ sessionId }),
    onHandBack: () => handBack.mutate({ sessionId }),
    onReconnect: () => udid && launch.onSelect(udid),
    onOpenTerminal: () => {},
    renderScreen: useScreen(
      sessionId,
      (status.streaming ?? status.phase?.kind === 'live')
        ? status.selected
        : null,
    ),
  };
}
