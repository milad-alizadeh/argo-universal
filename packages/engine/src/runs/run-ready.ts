import { setTimeout as delay } from 'node:timers/promises';
import type { RunConfigurationStatus, RunStartResult } from '@repo/contracts';
import { waitForTerminalExit } from '../lib/terminal-match';
import type { LiveRun } from './live-run';
import { readRunOutputTail } from './run-output';
import { portListening } from './run-ports';

const tailCharacters = 4000;

// Waits until the Run is ready, ends, or the time is up, and says how it stands: where it answers, or the end of its output.
export async function awaitReady(
  run: LiveRun,
  timeoutMs: number,
): Promise<RunStartResult> {
  const deadline = new AbortController();

  const outcome = await Promise.race([
    run.whenReady().then((): 'ready' => 'ready'),
    run.whenEnded().then((): 'ended' => 'ended'),
    delay(timeoutMs, 'timeout' as const, { signal: deadline.signal }),
  ]).finally(() => deadline.abort());

  const { record } = run;

  if (outcome === 'ready')
    return {
      ready: true,
      name: record.name,
      url: record.url,
      port: record.port,
    };

  await run.flushed();

  const status: RunConfigurationStatus = record.status;

  return {
    ready: false,
    name: record.name,
    status,
    exitCode: record.exitCode,
    tail: await readRunOutputTail(run.outputPath, tailCharacters),
  };
}

const readyPollMs = 100;

export async function watchReadiness(
  run: LiveRun,
  current: () => boolean,
  markReady: () => Promise<void>,
): Promise<void> {
  const matched = run.whenOutputMatches();

  if (matched) {
    const settled = new AbortController();

    await Promise.race([
      matched.then(() => waitForTerminalExit(settled.signal)),
      run.whenEnded(),
    ]).finally(() => settled.abort());

    if (current() && !run.whenReleased()) await markReady();

    return;
  }

  // A Run Configuration with no output pattern is ready once its port listens.
  while (current() && !run.whenReleased()) {
    const ready = await portListening(run.record.port);

    if (ready && current() && !run.whenReleased()) return markReady();
    await delay(readyPollMs);
  }
}
