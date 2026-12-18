import { fileURLToPath } from 'node:url';
import { lockDatabaseFolder, unlockDatabaseFolder } from '@repo/db';
import { releaseAgentGroups } from '@repo/engine/agent-runtime';
import { EngineMessage } from '@repo/engine/ipc';
import { resolveRuntimeDirectory } from '@repo/engine/server-runtime';
import { releaseShellGroups } from '@repo/engine/shell-runtime';
import { createRejectionCounter } from '@repo/machine-log';
import {
  type ChildHandle,
  type ChildMessage,
  type GroupRelease,
  once,
  startChild,
} from '@repo/process';
import { fromCallback } from 'xstate';
import {
  type EngineCommand,
  type EngineEvent,
  WatchModeMessage,
} from './engine-message';

const engineEntry = fileURLToPath(
  new URL('../engine/main.ts', import.meta.url),
);

// The Engine's HTTP close, Session stop and writer drain limits, plus five seconds; past this its group is killed.
const engineStopGraceMs = 25_000;

export interface EngineProcessInput {
  watch: boolean;
  missedPong?: () => void;
  // Tests start a stand-in Engine and shorten the kill timeout.
  entry?: string;
  killTimeoutMs?: number;
}

type Send = (event: EngineEvent) => void;

// Where the Engine recorded its Shells, and how long it gets to stop before its group is killed.
type ReleaseLimits = { home: string; graceMs: number };

// Starts the Engine as a group leader. ACP Agent groups watch for Engine IPC disconnect.
export const engineProcess = fromCallback<EngineCommand, EngineProcessInput>(
  ({ input, sendBack, receive }): (() => void) => {
    const engine = startEngine(input);

    const release = once((): Promise<GroupRelease> =>
      releaseEngine(engine, releaseLimits(input)),
    );

    const detach = watchEngine(engine, sendBack, input.missedPong);

    receive(
      (): void =>
        void release().then((outcome): void => reportExit(sendBack, outcome)),
    );

    return (): void => {
      detach();
      void release();
    };
  },
);

const startEngine = (input: EngineProcessInput): ChildHandle =>
  startChild(
    {
      label: 'Engine',
      entry: input.entry ?? engineEntry,
      args: input.watch ? ['--watch'] : [],
      execArgv: [
        '--import',
        import.meta.resolve('tsx'),
        ...(input.watch ? ['--watch'] : []),
      ],
    },
    { messages: true },
  );

const releaseLimits = (input: EngineProcessInput): ReleaseLimits => ({
  home: resolveRuntimeDirectory(),
  graceMs: input.killTimeoutMs ?? engineStopGraceMs,
});

// Release the Engine group first, then recorded Agent and Background Task groups.
const releaseEngine = async (
  engine: ChildHandle,
  { home, graceMs }: ReleaseLimits,
): Promise<GroupRelease> => {
  if ((await engine.stop(graceMs)) !== 'released') return 'unresolved';

  return releaseRecordedGroups(home);
};

// The records belong to whichever Engine owns the home. While another Engine holds it, as when a second Supervisor's
// Engine could not open the database, its Agents and Background Tasks are running Turns and stay.
const releaseRecordedGroups = async (home: string): Promise<GroupRelease> => {
  try {
    lockDatabaseFolder(home);
  } catch {
    return 'released';
  }

  try {
    const groups = await Promise.allSettled([
      releaseAgentGroups(home),
      releaseShellGroups(home),
    ]);

    return groups.every((group) => group.status === 'fulfilled')
      ? 'released'
      : 'unresolved';
  } finally {
    unlockDatabaseFolder(home);
  }
};

const reportExit = (send: Send, outcome: GroupRelease): void =>
  send({
    type: outcome === 'released' ? 'engine.exited' : 'engine.unresolved',
  });

const watchEngine = (
  engine: ChildHandle,
  send: Send,
  missedPong?: () => void,
): (() => void) => {
  let watching = true;
  const stopListening = engine.onMessage(messageReceiver(send, missedPong));

  void engine.exited.then((exit): void => {
    if (watching) send({ type: 'engine.exit', code: exit.code });
  });

  return (): void => {
    watching = false;
    stopListening();
  };
};

const messageReceiver = (
  send: Send,
  missedPong?: () => void,
): ((raw: ChildMessage) => void) => {
  const rejections = createRejectionCounter('supervisor');

  return (raw: ChildMessage): void => {
    const message = EngineMessage.safeParse(raw);

    if (message.success) return relayMessage(send, message.data, missedPong);

    if (WatchModeMessage.safeParse(raw).success) return;

    rejections.report('unrecognised engine message', message.error.issues);
  };
};

const relayMessage = (
  send: Send,
  message: typeof EngineMessage._output,
  missedPong?: () => void,
): void => {
  switch (message.type) {
    case 'ready':
      return send({ type: 'engine.ready', port: message.port });
    case 'heartbeat':
      return send({ type: 'engine.heartbeat', load: message.load });
    case 'missed-voice-pong':
      return missedPong?.();
  }
};
