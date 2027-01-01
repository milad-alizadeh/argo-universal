import type { SimulatorStatus } from '@repo/contracts';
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
  inOrder,
  SimulatorScreen,
  type SessionSimulator,
  type SimulatorScreenProps,
  type SimulatorSkinState,
} from '#features/sessions';
import { readinessOf, type SimulatorReadiness } from './simulator-readiness';
import { useDeviceTyping } from './use-device-typing';
import { useSimulatorBackend } from './use-simulator-backend';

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

interface WatchedSimulator extends SimulatorReadiness {
  status: SimulatorStatus;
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
    ...readinessOf(live, status),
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

// The picture of the open device: its frames from the Server's stream, and the person's finger back, live.
function useScreen(
  sessionId: string,
  frameDevice: string | null,
  inputReady: boolean,
): SessionSimulator['renderScreen'] {
  const client = useTRPCClient();

  const [touchError, setTouchError] = useState<{ message: string } | null>(
    null,
  );

  useSimulatorErrorToast([{ error: touchError }]);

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

  // Sent through the client itself, not a mutation hook: a drag sends a move each frame and must not render the view each time.
  const send = useMemo(
    () =>
      inOrder(async ({ phase, point }) => {
        await client.simulator.touch
          .mutate({ sessionId, phase, ...point })
          .catch(setTouchError);
      }),
    [client, sessionId],
  );

  // Only a press waits for input to be ready; a finger already down still moves and lifts.
  const onTouch = useCallback<SimulatorScreenProps['onTouch']>(
    (touch) => {
      if (touch.phase !== 'down' || inputReady) send(touch);

      if (touch.phase === 'down' && inputReady) setTouchError(null);
    },
    [send, inputReady],
  );

  return () => <SimulatorScreen listen={listen} onTouch={onTouch} />;
}

// The chrome never changes for a device, so it is read once. While it loads, the stage reserves its place without a border.
function useSimulatorSkin(udid: string | undefined): SimulatorSkinState {
  const query = useQuery(
    useTRPC().simulator.skin.queryOptions(udid ? { udid } : skipToken, {
      // A skin never changes; no skin is asked for again when the view next shows.
      staleTime: (cached) => (cached.state.data ? Infinity : 0),
      retry: false,
    }),
  );

  if (udid !== undefined && query.isPending) return { kind: 'loading' };

  return query.data ? { kind: 'ready', skin: query.data } : { kind: 'none' };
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
  'onSelect' | 'onOpen' | 'onStart' | 'onPlay'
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
  const { mutate: playApp } = play;

  const open = useCallback(() => {
    if (!openingFromRun.current) selectDevice({ sessionId });
  }, [selectDevice, sessionId]);

  return {
    select,
    play,
    onSelect: (device) => selectDevice({ sessionId, udid: device }),
    onOpen: open,
    onStart: () => selectDevice({ sessionId }),
    onPlay: (runName) => {
      openingFromRun.current = true;
      playApp(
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

type DeviceCommands<Name extends keyof SessionSimulator> = Pick<
  SessionSimulator,
  Name
> & { error: { message: string } | null };

// Each mutation is taken apart so the commands stay the same between renders: a mutation's result is a new object each time, while `mutate` is not.
function useDeviceLifecycle(
  sessionId: string,
  rebuilds: boolean,
): DeviceCommands<'onRebuildNative' | 'onShutdown'> {
  const trpc = useTRPC();
  const rebuild = useMutation(trpc.simulator.rebuildNative.mutationOptions());
  const shutdown = useMutation(trpc.simulator.shutdown.mutationOptions());
  const { mutate: rebuildNative } = rebuild;
  const { mutate: shutdownDevice } = shutdown;

  return {
    onRebuildNative: rebuilds ? () => rebuildNative({ sessionId }) : undefined,
    onShutdown: (device) => shutdownDevice({ sessionId, udid: device }),
    error: rebuild.error ?? shutdown.error,
  };
}

// Who drives the device: the person takes control from the Agent, and hands it back.
function useDeviceControl(
  sessionId: string,
  inputReady: boolean,
): DeviceCommands<'onTakeControl' | 'onHandBack'> {
  const trpc = useTRPC();
  const takeControl = useMutation(trpc.simulator.takeControl.mutationOptions());
  const handBack = useMutation(trpc.simulator.handBack.mutationOptions());
  const { mutate: takeDeviceControl } = takeControl;
  const { mutate: handDeviceBack } = handBack;

  return {
    onTakeControl: () => {
      if (inputReady) takeDeviceControl({ sessionId });
    },
    onHandBack: () => {
      if (inputReady) handDeviceBack({ sessionId });
    },
    error: takeControl.error ?? handBack.error,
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
  const { status, frameDevice, inputReady, autoOpenReady } = useSimulatorStatus(
    sessionId,
    active,
  );

  const launch = useSimulatorLaunch(sessionId, status);
  const { onOpen, onStart, onPlay, onSelect } = launch;

  const { error: lifecycleError, ...lifecycle } = useDeviceLifecycle(
    sessionId,
    // Peach has no Xcode build to make again.
    status.build === 'metro' && status.backend !== 'peach',
  );

  const { error: controlError, ...control } = useDeviceControl(
    sessionId,
    inputReady,
  );

  const { error: backendError, ...backend } = useSimulatorBackend(sessionId);

  const { error: typingError, ...typing } = useDeviceTyping(
    sessionId,
    inputReady,
  );

  useSimulatorErrorToast([
    launch.select,
    launch.play,
    { error: lifecycleError },
    { error: controlError },
    { error: backendError },
    { error: typingError },
  ]);

  const udid = status.selected ?? undefined;

  return {
    status,
    skin: useSimulatorSkin(udid),
    onOpen: autoOpenReady ? onOpen : waitToOpen,
    onStart,
    onPlay,
    onSelect,
    ...lifecycle,
    ...control,
    ...backend,
    ...typing,
    onReconnect: () => udid && onSelect(udid),
    onOpenTerminal: () => {},
    renderScreen: useScreen(sessionId, frameDevice, inputReady),
  };
}
