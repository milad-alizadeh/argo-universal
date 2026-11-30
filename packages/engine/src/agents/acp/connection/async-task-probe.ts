import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AnyMessage, ClientCapabilities } from '@agentclientprotocol/sdk';
import { z } from 'zod';

/*
 * Prototype, off by default, awaiting the owner's call on an ADR-0016 exception: no Argo update
 * carries a background workflow yet, so claude-agent-acp's JetBrains AIR async task updates are
 * kept for inspection and held back from the SDK, which would reject them.
 */
const enabled = (): boolean => process.env.ARGO_ASYNC_TASKS === '1';

const logPath = (): string =>
  process.env.ARGO_ASYNC_TASKS_LOG ?? join(tmpdir(), 'argo-async-tasks.jsonl');

const airAsyncTasks = { version: 1, capabilities: ['asyncTasks'] };

const AsyncTaskUpdate = z.object({
  method: z.literal('session/update'),
  params: z.object({
    update: z.object({
      sessionUpdate: z.enum([
        'async_task_spawned',
        'async_task_progress',
        'async_task_state_update',
      ]),
    }),
  }),
});

export const advertiseAsyncTasks = (
  capabilities: ClientCapabilities,
): ClientCapabilities =>
  enabled()
    ? {
        ...capabilities,
        _meta: { ...capabilities._meta, jetbrains: { air: airAsyncTasks } },
      }
    : capabilities;

export type WriteLine = (line: string) => void;

const appendToLog: WriteLine = (line) => appendFileSync(logPath(), line);

/** Whether the message was an async task update, kept and held back from the SDK. */
export function consumeAsyncTaskUpdate(
  message: AnyMessage,
  write: WriteLine = appendToLog,
): boolean {
  if (!enabled() || !AsyncTaskUpdate.safeParse(message).success) return false;

  // The probe must never take the connection down with it.
  try {
    write(`${JSON.stringify({ at: Date.now(), message })}\n`);
  } catch (error) {
    console.error('ACP async task probe could not write its log', error);
  }

  return true;
}
