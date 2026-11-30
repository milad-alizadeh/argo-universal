import { appendFileSync } from 'node:fs';
import type { AnyMessage, ClientCapabilities } from '@agentclientprotocol/sdk';

/*
 * Prototype, off by default. ARGO_ASYNC_TASKS=1 advertises JetBrains AIR's `asyncTasks`, so
 * claude-agent-acp reports background tasks (workflows, background agents, shells, monitors) as
 * `async_task_spawned`, `async_task_progress` and `async_task_state_update`. They are appended to
 * ARGO_ASYNC_TASKS_LOG as JSON lines and not dispatched: no Argo update carries them yet.
 */
const enabled = (): boolean => process.env.ARGO_ASYNC_TASKS === '1';

const asyncTaskUpdates = new Set([
  'async_task_spawned',
  'async_task_progress',
  'async_task_state_update',
]);

export const withAsyncTaskProbe = (
  capabilities: ClientCapabilities,
): ClientCapabilities =>
  enabled()
    ? {
        ...capabilities,
        _meta: {
          ...capabilities._meta,
          jetbrains: { air: { version: 1, capabilities: ['asyncTasks'] } },
        },
      }
    : capabilities;

const sessionUpdateKind = (message: AnyMessage): unknown =>
  'method' in message && message.method === 'session/update'
    ? (message.params as { update?: { sessionUpdate?: unknown } } | undefined)
        ?.update?.sessionUpdate
    : undefined;

/** True when the message was an async task update, recorded and held back from the SDK. */
export const recordAsyncTask = (message: AnyMessage): boolean => {
  const kind = sessionUpdateKind(message);
  if (typeof kind !== 'string' || !asyncTaskUpdates.has(kind)) return false;

  const log = process.env.ARGO_ASYNC_TASKS_LOG;
  if (log)
    appendFileSync(log, `${JSON.stringify({ at: Date.now(), message })}\n`);

  return true;
};
