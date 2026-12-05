import { setTimeout as delay } from 'node:timers/promises';

const exitWindowMs = 50;

/*
 * A PTY can deliver its last text before the exit notification. The caller
 * races this short delay with the terminal's real exit.
 */
export function waitForTerminalExit(signal: AbortSignal): Promise<void> {
  return delay(exitWindowMs, undefined, { signal });
}
