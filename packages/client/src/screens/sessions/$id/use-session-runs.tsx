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
  type CallFailure,
  failureMessage,
  subscriptionFailure,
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

const messageOf = (error: CallFailure | null): string | undefined =>
  error ? failureMessage(error) : undefined;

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
  const failure = subscriptionFailure(stream);
  useErrorToast(
    failure ? { title: 'Runs', message: failureMessage(failure) } : undefined,
  );

  return status.data ?? pendingStatus;
}

function showDraftError(error: CallFailure): void {
  showToast({
    title: 'Runs',
    message: failureMessage(error).split('\n', 1)[0],
    tone: 'danger',
  });
}

type RunCommands = Pick<SessionRuns, 'onStart' | 'onStop' | 'onRestart'> & {
  error: string | undefined;
};

// Each mutation is taken apart so the commands stay the same between renders: a mutation's result is a new object each time, while `mutate` is not.
function useRunCommands(sessionId: string): RunCommands {
  const trpc = useTRPC();

  const { mutate: startRun, error: startError } = useMutation(
    trpc.run.start.mutationOptions(),
  );

  const { mutate: stopRun, error: stopError } = useMutation(
    trpc.run.stop.mutationOptions(),
  );

  const { mutate: restartRun, error: restartError } = useMutation(
    trpc.run.restart.mutationOptions(),
  );

  return {
    onStart: (name) => startRun({ sessionId, name }),
    onStop: (name) => stopRun({ sessionId, name }),
    onRestart: (name) => restartRun({ sessionId, name }),
    error: messageOf(startError ?? stopError ?? restartError),
  };
}

// A Checkout with no Run Configurations offers to draft one.
function useRunDraft(
  sessionId: string,
  offered: boolean,
): SessionRuns['draft'] {
  const trpc = useTRPC();

  const { mutate, isPending } = useMutation(
    trpc.run.draft.mutationOptions({
      onError: showDraftError,
    }),
  );

  return offered
    ? { pending: isPending, onPress: () => mutate({ sessionId }) }
    : undefined;
}

export function useSessionRuns(
  sessionId: string,
  active: boolean,
): SessionRuns {
  const status = useRunStatus(sessionId, active);
  const { error, ...commands } = useRunCommands(sessionId);

  const draft = useRunDraft(
    sessionId,
    active && status.configurationMissing === true,
  );

  const shells = useShellControls(sessionId, active, status.shells);
  const message = status.configurationError ?? error ?? shells.failure;

  useErrorToast(message ? { title: 'Runs', message } : undefined);

  return {
    runs: status.configurations,
    draft,
    defaultGroup: useRunGroupControls(sessionId, status.defaultGroup),
    ...shells.controls,
    ...commands,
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

  const { mutate: open, error: openError } = useMutation(
    trpc.terminal.open.mutationOptions(),
  );

  const { mutate: close, error: closeError } = useMutation(
    trpc.terminal.close.mutationOptions(),
  );

  return {
    failure: messageOf(openError ?? closeError),
    controls: {
      shells,
      openShell: active
        ? (opened) => open({ sessionId }, { onSuccess: opened })
        : undefined,
      closeShell: (shellId) => close({ sessionId, shellId }),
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

  const {
    mutate: startGroup,
    data: started,
    error: startError,
  } = useMutation(trpc.run.startGroup.mutationOptions());

  const { mutate: stopGroup, error: stopError } = useMutation(
    trpc.run.stopGroup.mutationOptions(),
  );

  const failedMember = started?.members.find((member) => 'error' in member);

  const message = messageOf(startError ?? stopError) ?? failedMember?.error;

  useErrorToast(message ? { title: 'Runs', message } : undefined);

  if (!status) return undefined;

  return {
    status,
    onStart: () => startGroup({ sessionId, name: status.name }),
    onStop: () => stopGroup({ sessionId, name: status.name }),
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
          onError: (error) => setFailure(failureMessage(error)),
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
        .catch((error: Error) => setFailure(failureMessage(error)));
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
          .catch((error: Error) => setFailure(failureMessage(error)));
      });
    },
    [client, enabled, target, pending, sessionId, setFailure],
  );
}
