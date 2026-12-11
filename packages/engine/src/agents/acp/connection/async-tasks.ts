import type {
  AnyMessage,
  ClientCapabilities,
  ClientContext,
} from '@agentclientprotocol/sdk/unstable';
import { z } from 'zod';
import type { RejectionReporter } from './schema-reader';

/*
 * ADR-0016's fourth recorded exception: claude-agent-acp sends JetBrains AIR async task updates to
 * clients that advertise `asyncTasks`, and they are how a background workflow reports itself. The SDK
 * reads none of them, so this reader takes them off the input stream: each reaches its Session, and a
 * malformed one is reported and counted.
 * Delete this once ACP carries background tasks.
 */
const airAsyncTasks = { version: 1, capabilities: ['asyncTasks'] };

export const advertiseAsyncTasks = (
  capabilities: ClientCapabilities,
): ClientCapabilities => ({
  ...capabilities,
  _meta: { ...capabilities._meta, jetbrains: { air: airAsyncTasks } },
});

const Stopped = z.object({ stopped: z.literal(true) });

// Asks the Agent to stop one async task; it reports the task's end as any other.
export const stopAsyncTask = async (
  lease: { agent: ClientContext; sessionId: string },
  asyncTaskId: string,
): Promise<void> => {
  const response = await lease.agent.request<unknown>(
    '_session/async_task/stop',
    { sessionId: lease.sessionId, asyncTaskId },
  );

  if (!Stopped.safeParse(response).success)
    throw new Error('The Agent did not stop the task');
};

// A task in one of these states has not ended; any other state the Agent reports ends it.
const ongoingStates = new Set(['pending', 'running', 'paused']);

export const asyncTaskEnded = (state: string): boolean =>
  !ongoingStates.has(state);

const sessionUpdateMethod = 'session/update';

const kinds = [
  'async_task_spawned',
  'async_task_progress',
  'async_task_state_update',
] as const;

const Spawned = z.object({
  sessionUpdate: z.literal('async_task_spawned'),
  asyncTaskId: z.string().min(1),
  name: z.string(),
  taskType: z.string(),
  description: z.string().nullish(),
  toolCallId: z.string().nullish(),
  canStop: z.boolean().nullish(),
});

const Progress = z.object({
  sessionUpdate: z.literal('async_task_progress'),
  asyncTaskId: z.string().min(1),
  description: z.string().nullish(),
  lastToolName: z.string().nullish(),
  toolCallId: z.string().nullish(),
  usage: z.object({ totalTokens: z.number() }).nullish(),
});

const StateUpdated = z.object({
  sessionUpdate: z.literal('async_task_state_update'),
  asyncTaskId: z.string().min(1),
  state: z.string(),
  outputFilePath: z.string().nullish(),
  toolCallId: z.string().nullish(),
});

const AsyncTaskUpdate = z.discriminatedUnion('sessionUpdate', [
  Spawned,
  Progress,
  StateUpdated,
]);

export type AsyncTaskUpdate = z.infer<typeof AsyncTaskUpdate>;

export type AsyncTaskNotification = {
  sessionId: string;
  update: AsyncTaskUpdate;
};

const Notification = z.object({
  method: z.literal(sessionUpdateMethod),
  params: z.object({ sessionId: z.string(), update: AsyncTaskUpdate }),
});

const Signature = z.object({
  method: z.literal(sessionUpdateMethod),
  params: z.object({
    update: z.object({ sessionUpdate: z.enum(kinds) }),
  }),
});

// An async task update never reaches the SDK; `notification` is absent when it was malformed.
export type AsyncTaskRead =
  | { held: false }
  | { held: true; notification?: AsyncTaskNotification };

export const createAsyncTaskReader =
  (rejections: RejectionReporter) =>
  (message: AnyMessage): AsyncTaskRead => {
    if (!Signature.safeParse(message).success) return { held: false };
    const read = Notification.safeParse(message);

    if (read.success) return { held: true, notification: read.data.params };

    rejections.report('Rejected async task update', read.error);

    return { held: true };
  };
