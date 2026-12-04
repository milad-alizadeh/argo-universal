import type { RunStatusResult } from '@repo/contracts';
import { showToast, useErrorToast } from '@repo/kit/primitives/overlays/toast';
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import {
  useConnectionState,
  useResubscribeOnReconnect,
  useTRPC,
  useTRPCClient,
} from '#features/connection';
import {
  RunTerminal,
  runIsActive,
  type RunOutputSource,
  type SessionRuns,
} from '#features/sessions';
import { LatestTerminalSize } from './latest-terminal-size';
import {
  runTabKey,
  shellTabKey,
  type TerminalKey,
  type TerminalTarget,
  terminalTarget,
} from './session-terminal-tabs';

const pendingStatus: RunStatusResult = { configurations: [] };

// Keep Runs and Shells together under the Server-prefixed Session subscription key.
function useRunStatus(sessionId: string, active: boolean): RunStatusResult {
  const trpc = useTRPC();
  const cache = useQueryClient();

  const options = trpc.run.watchStatus.subscriptionOptions(
    { sessionId },
    { enabled: active },
  );

  const stream = useSubscription({
    ...options,
    // Bind the reply to the key that opened the stream, even during a change of Session or Server.
    subscribe: (callbacks) =>
      options.subscribe({
        ...callbacks,
        onData: (snapshot) => {
          cache.setQueryData(options.queryKey, snapshot);
          callbacks.onData?.(snapshot);
        },
      }),
  });

  const status = useQuery<RunStatusResult>({
    queryKey: options.queryKey,
    queryFn: skipToken,
  });

  useResubscribeOnReconnect(stream);
  useErrorToast(
    stream.error ? { title: 'Runs', message: stream.error.message } : undefined,
  );

  return status.data ?? pendingStatus;
}

function showDraftError({ message }: { message: string }): void {
  showToast({
    title: 'Runs',
    message: message.split('\n', 1)[0],
    tone: 'danger',
  });
}

export function useSessionRuns(
  sessionId: string,
  active: boolean,
): SessionRuns {
  const trpc = useTRPC();
  const status = useRunStatus(sessionId, active);
  const start = useMutation(trpc.run.start.mutationOptions());
  const stop = useMutation(trpc.run.stop.mutationOptions());
  const restart = useMutation(trpc.run.restart.mutationOptions());

  const draft = useMutation(
    trpc.run.draft.mutationOptions({
      onError: showDraftError,
    }),
  );

  const shells = useShellControls(sessionId, active, status.shells);

  const message =
    status.configurationError ??
    start.error?.message ??
    stop.error?.message ??
    restart.error?.message ??
    shells.failure;

  useErrorToast(message ? { title: 'Runs', message } : undefined);

  return {
    runs: status.configurations,
    draft:
      active && status.configurationMissing
        ? {
            pending: draft.isPending,
            onPress: () => draft.mutate({ sessionId }),
          }
        : undefined,
    defaultGroup: useRunGroupControls(sessionId, status.defaultGroup),
    ...shells.controls,
    onStart: (name) => start.mutate({ sessionId, name }),
    onStop: (name) => stop.mutate({ sessionId, name }),
    onRestart: (name) => restart.mutate({ sessionId, name }),
    renderTerminal: (run, visible, compact) => (
      <ConnectedTerminal
        key={sessionId}
        {...{ sessionId, compact }}
        tabKey={runTabKey(run.name)}
        name={run.name}
        interactive={runIsActive(run)}
        active={active && visible}
      />
    ),
  };
}

type ShellControls = {
  controls: Pick<
    SessionRuns,
    'shells' | 'openShell' | 'closeShell' | 'renderShell'
  >;
  failure: string | undefined;
};

function useShellControls(
  sessionId: string,
  active: boolean,
  shells: SessionRuns['shells'],
): ShellControls {
  const trpc = useTRPC();
  const open = useMutation(trpc.terminal.open.mutationOptions());
  const close = useMutation(trpc.terminal.close.mutationOptions());

  return {
    failure: open.error?.message ?? close.error?.message,
    controls: {
      shells,
      openShell: active
        ? (opened) => open.mutate({ sessionId }, { onSuccess: opened })
        : undefined,
      closeShell: (shellId) => close.mutate({ sessionId, shellId }),
      renderShell: (shell, visible, compact) => (
        <ConnectedTerminal
          key={shell.id}
          sessionId={sessionId}
          tabKey={shellTabKey(shell.id)}
          name={shell.name}
          interactive
          active={active && visible}
          compact={compact}
        />
      ),
    },
  };
}

function useRunGroupControls(
  sessionId: string,
  status: RunStatusResult['defaultGroup'],
): SessionRuns['defaultGroup'] {
  const trpc = useTRPC();
  const start = useMutation(trpc.run.startGroup.mutationOptions());
  const stop = useMutation(trpc.run.stopGroup.mutationOptions());
  const failedMember = start.data?.members.find((member) => 'error' in member);

  const message =
    start.error?.message ?? stop.error?.message ?? failedMember?.error;

  useErrorToast(message ? { title: 'Runs', message } : undefined);

  if (!status) return undefined;

  return {
    status,
    onStart: () => start.mutate({ sessionId, name: status.name }),
    onStop: () => stop.mutate({ sessionId, name: status.name }),
  };
}

type ConnectedTerminalProps = {
  sessionId: string;
  tabKey: TerminalKey;
  name: string;
  interactive: boolean;
  active: boolean;
  compact?: boolean;
};

function ConnectedTerminal({
  sessionId,
  tabKey,
  name,
  interactive,
  active,
  compact,
}: ConnectedTerminalProps): ReactElement {
  const client = useTRPCClient();
  const connected = useConnectionState() === 'open' && active;
  const target = useMemo(() => terminalTarget(tabKey), [tabKey]);
  const [failure, setFailure] = useState<string>();

  const listen = useCallback<RunOutputSource>(
    (cursor, receive) => {
      const subscription = client.run.output.subscribe(
        { sessionId, ...target, cursor },
        {
          onData: receive,
          onError: (error) => setFailure(error.message),
        },
      );

      return (): void => subscription.unsubscribe();
    },
    [client, sessionId, target],
  );

  const onInput = useCallback(
    async (input: string): Promise<void> => {
      await client.terminal.send
        .mutate({ sessionId, ...target, input })
        .catch((error: Error) => setFailure(error.message));
    },
    [client, sessionId, target],
  );

  const onResize = useTerminalResize({
    sessionId,
    target,
    enabled: connected && interactive,
    setFailure,
  });

  useErrorToast(failure ? { title: 'Terminal', message: failure } : undefined);

  return (
    <RunTerminal
      {...{ name, interactive, connected, listen, onInput, onResize, compact }}
    />
  );
}

type Resize = {
  sessionId: string;
  target: TerminalTarget;
  enabled: boolean;
  setFailure: (message: string) => void;
};

function useTerminalResize({
  sessionId,
  target,
  enabled,
  setFailure,
}: Resize): (columns: number, rows: number) => void {
  const client = useTRPCClient();
  const [pending] = useState(() => new LatestTerminalSize());

  return useCallback(
    (columns, rows) => {
      if (!enabled) return;

      pending.request({ columns, rows }, async (size) => {
        await client.terminal.resize
          .mutate({ sessionId, ...target, ...size })
          .catch((error: Error) => setFailure(error.message));
      });
    },
    [client, enabled, target, pending, sessionId, setFailure],
  );
}
