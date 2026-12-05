import type { SimulatorSkin, SimulatorStatus } from '@repo/contracts';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import {
  type QueryClient,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  type TRPC,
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

const statusKeptFor = 300_000;

interface WatchedSimulator {
  status: SimulatorStatus;
  frameDevice: string | null;
  inputReady: boolean;
  autoOpenReady: boolean;
}

function useSimulatorStatus(
  sessionId: string,
  active: boolean,
): WatchedSimulator {
  const client = useTRPCClient();
  const cache = useQueryClient();

  const watch = useMemo(
    () => ({ client, sessionId, active }),
    [client, sessionId, active],
  );

  const [answered, setAnswered] = useState<typeof watch>();

  const options = useTRPC().simulator.watch.subscriptionOptions(
    { sessionId },
    { enabled: active },
  );

  const stream = useSubscription(
    keepWatchedStatus(options, cache, (ready) => {
      setAnswered(ready ? watch : undefined);
    }),
  );

  const status = useQuery<SimulatorStatus>({
    queryKey: options.queryKey,
    queryFn: skipToken,
    gcTime: statusKeptFor,
  }).data;

  useResubscribeOnReconnect(stream);

  const live =
    active && answered === watch && stream.status === 'pending'
      ? stream.data
      : undefined;

  return {
    status: status ?? unavailable,
    // Play can change the phase while the current device still sends frames.
    frameDevice:
      live &&
      (live.streaming ?? live.phase?.kind === 'live') &&
      live.selected === status?.selected
        ? live.selected
        : null,
    // A kept empty status does not say that the Server still needs to open a device.
    autoOpenReady:
      live?.available === true && live.phase === null && live.selected === null,
    inputReady:
      live?.phase?.kind === 'live' &&
      status?.phase?.kind === 'live' &&
      live.selected !== null &&
      live.selected === status.selected &&
      live.control === status.control,
  };
}

type WatchOptions = ReturnType<
  TRPC['simulator']['watch']['subscriptionOptions']
>;

// Each reply belongs to the Server and Session that opened this subscription.
function keepWatchedStatus(
  options: WatchOptions,
  cache: QueryClient,
  markReady: (ready: boolean) => void,
): WatchOptions {
  return {
    ...options,
    subscribe: (callbacks) => {
      let subscribed = true;

      const subscription = options.subscribe({
        ...callbacks,
        onStarted: () => {
          if (!subscribed) return;
          markReady(false);
          callbacks.onStarted?.();
        },
        onData: (status) => {
          if (!subscribed) return;
          cache.setQueryData(options.queryKey, status);
          markReady(true);
          callbacks.onData?.(status);
        },
      });

      return {
        unsubscribe: (): void => {
          subscribed = false;
          subscription.unsubscribe();
        },
      };
    },
  };
}

// The picture of the open device: its frames from the Server's stream, and the person's touches back.
function useScreen(
  sessionId: string,
  frameDevice: string | null,
  inputReady: boolean,
): SessionSimulator['renderScreen'] {
  const client = useTRPCClient();
  const trpc = useTRPC();
  const tap = useMutation(trpc.simulator.tap.mutationOptions());
  const swipe = useMutation(trpc.simulator.swipe.mutationOptions());

  useSimulatorErrorToast([tap, swipe]);

  const listen = useCallback<SimulatorScreenProps['listen']>(
    (receive) => {
      if (!frameDevice) return (): void => {};

      const subscription = client.simulator.frames.subscribe(
        { sessionId },
        { onData: receive },
      );

      return (): void => subscription.unsubscribe();
    },
    [client, sessionId, frameDevice],
  );

  return () => (
    <SimulatorScreen
      listen={listen}
      onTap={({ x, y }) => {
        if (inputReady) tap.mutate({ sessionId, x, y });
      }}
      onSwipe={(from, to, durationMs) => {
        if (inputReady) swipe.mutate({ sessionId, from, to, durationMs });
      }}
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
  const { mutate: selectDevice } = select;

  const open = useCallback(() => {
    if (!openingFromRun.current) selectDevice({ sessionId });
  }, [selectDevice, sessionId]);

  return {
    select,
    play,
    onSelect: (device) => select.mutate({ sessionId, udid: device }),
    onOpen: open,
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

const waitToOpen = (): void => {};

/*
 * The Checkout's Simulator. It watches the Server while the Session is shown. The page supplies `onOpenTerminal`, since it
 * holds the panels a Run's Terminal opens in.
 */
export function useSessionSimulator(
  sessionId: string,
  active: boolean,
): SessionSimulator {
  const { status, frameDevice, inputReady, autoOpenReady } = useSimulatorStatus(
    sessionId,
    active,
  );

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
    onOpen: autoOpenReady ? launch.onOpen : waitToOpen,
    onPlay: launch.onPlay,
    onSelect: launch.onSelect,
    onRebuildNative:
      status.build === 'metro'
        ? () => rebuild.mutate({ sessionId })
        : undefined,
    onShutdown: (device) => shutdown.mutate({ sessionId, udid: device }),
    onTakeControl: () => {
      if (inputReady) takeControl.mutate({ sessionId });
    },
    onHandBack: () => {
      if (inputReady) handBack.mutate({ sessionId });
    },
    onReconnect: () => udid && launch.onSelect(udid),
    onOpenTerminal: () => {},
    renderScreen: useScreen(sessionId, frameDevice, inputReady),
  };
}
