import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backoffBaseMs,
  crashWindowMs,
  heartbeatTimeoutMs,
  maxCrashesInWindow,
  readyTimeoutMs,
  sleepJumpMarginMs,
  supervisorMachine,
} from './machine';
import {
  createMockEngine,
  engines,
  latestEngine,
  supervisor,
  supervisorStartedAt,
  readyEngineEvent,
  engineExitedEvent,
  stopServerEvent,
  heartbeatEngineEvent,
  startSupervisorActor,
} from './machine-fixture.mocks';

const crashLatestEngine = (): void =>
  latestEngine().send({ type: engineExitedEvent, code: 1 });

const keepRunningFor = (milliseconds: number): void => {
  latestEngine().send({ type: readyEngineEvent, port: 7337 });

  for (let waited = 0; waited < milliseconds; waited += 1000) {
    vi.advanceTimersByTime(1000);
    latestEngine().send({ type: heartbeatEngineEvent });
  }
};

// Crashes the Engine and returns how long the Supervisor waited before it started the next one.
const crashAndWaitForRestart = (): number => {
  const before = engines.length;
  crashLatestEngine();
  let waited = 0;

  while (engines.length === before) {
    if (waited >= 60_000) throw new Error('The engine was not restarted');
    vi.advanceTimersByTime(100);
    waited += 100;
  }

  return waited;
};

// What the real server.json actions do on disk, and the crash window, which traversal cannot reach.
describe('supervisor', (): void => {
  let home: string;

  const serverJsonPath = (): string => join(home, 'server.json');

  const readServerJson = (): ReturnType<typeof JSON.parse> =>
    JSON.parse(readFileSync(serverJsonPath(), 'utf8'));

  const otherServerAddress = {
    pid: process.pid + 1,
    port: 7337,
    version: '1.2.3',
    startedAt: '2026-10-02T00:00:00.000Z',
  };

  const writeOtherServerJson = (): void =>
    writeFileSync(serverJsonPath(), JSON.stringify(otherServerAddress));

  const startSupervisor = (options?: {
    watch?: boolean;
    now?: () => number;
  }): typeof supervisor => {
    startSupervisorActor(
      supervisorMachine.provide({
        actors: { engine: createMockEngine({ exitsWhenAsked: true }) },
      }),
      {
        now: options?.now ?? ((): number => Date.now()),
        home,
        version: '1.2.3',
        startedAt: supervisorStartedAt,
        watch: options?.watch ?? false,
      },
    );

    return supervisor;
  };

  beforeEach((): void => {
    home = mkdtempSync(join(tmpdir(), 'server-supervisor-'));
  });

  afterEach((): void => {
    rmSync(home, { recursive: true, force: true });
  });

  it('writes server.json atomically with its own pid and the engine port', (): void => {
    startSupervisor();
    expect(existsSync(serverJsonPath())).toBe(false);

    latestEngine().send({ type: readyEngineEvent, port: 7337 });

    expect(readServerJson()).toEqual({
      pid: process.pid,
      port: 7337,
      version: '1.2.3',
      startedAt: supervisorStartedAt,
    });
    expect(readdirSync(home)).toEqual(['server.json']);
  });

  // A crowded Mac stretched startup recovery to 40 seconds, and a 15-second limit restarted it until the Server failed.
  it('waits out an Engine that takes 40 seconds to report ready', (): void => {
    startSupervisor();
    vi.advanceTimersByTime(40_000);

    latestEngine().send({ type: readyEngineEvent, port: 7337 });

    expect(engines).toHaveLength(1);
    expect(supervisor.getSnapshot().value).toBe('running');
  });

  // A busy event loop holds heartbeats for seconds; the Engine that recovers keeps running.
  it('keeps an Engine whose heartbeat is 20 seconds late', (): void => {
    startSupervisor();
    latestEngine().send({ type: readyEngineEvent, port: 7337 });
    vi.advanceTimersByTime(20_000);

    latestEngine().send({ type: heartbeatEngineEvent });

    expect(engines).toHaveLength(1);
    expect(supervisor.getSnapshot().value).toBe('running');
  });

  // A file change stops heartbeats until the replacement Engine is ready. On 2026-12-08 that gap passed 30 seconds and the Supervisor killed the replacement before it listened.
  it('keeps a watch-mode Engine silent for a whole restart, then stops a longer silence', (): void => {
    startSupervisor({ watch: true });
    latestEngine().send({ type: readyEngineEvent, port: 7337 });

    vi.advanceTimersByTime(readyTimeoutMs - 1);

    expect(supervisor.getSnapshot().value).toBe('running');
    expect(latestEngine().askedToStop).toBe(false);
    expect(engines).toHaveLength(1);

    latestEngine().send({ type: readyEngineEvent, port: 7337 });

    expect(engines).toHaveLength(1);
    expect(supervisor.getSnapshot().value).toBe('running');

    vi.advanceTimersByTime(readyTimeoutMs);

    expect(latestEngine().askedToStop).toBe(true);
    expect(supervisor.getSnapshot().matches('backingOff')).toBe(true);
    expect(engines).toHaveLength(1);
  });

  it('stops an Engine that stays silent for one heartbeat when watch is off', (): void => {
    startSupervisor();
    latestEngine().send({ type: readyEngineEvent, port: 7337 });

    vi.advanceTimersByTime(heartbeatTimeoutMs);

    expect(latestEngine().askedToStop).toBe(true);
    expect(supervisor.getSnapshot().matches('backingOff')).toBe(true);
    expect(engines).toHaveLength(1);
  });

  it('does not SIGTERM a healthy Engine on a macOS sleep/wake wall-clock jump', (): void => {
    let wallClock = 1_000_000;

    startSupervisor({ now: (): number => wallClock });
    latestEngine().send({ type: readyEngineEvent, port: 7337 });
    // Simulate a 5-minute macOS lid-close sleep: wall clock jumps far past heartbeatTimeoutMs + sleepJumpMarginMs.
    wallClock += heartbeatTimeoutMs + sleepJumpMarginMs + 300_000;
    vi.advanceTimersByTime(heartbeatTimeoutMs);

    expect(latestEngine().askedToStop).toBe(false);
    expect(supervisor.getSnapshot().value).toBe('running');
    expect(engines).toHaveLength(1);
  });

  it('still stops an Engine that genuinely hangs after surviving a wake jump', (): void => {
    let wallClock = 1_000_000;

    startSupervisor({ now: (): number => wallClock });
    latestEngine().send({ type: readyEngineEvent, port: 7337 });
    wallClock += heartbeatTimeoutMs + sleepJumpMarginMs + 300_000;
    vi.advanceTimersByTime(heartbeatTimeoutMs);

    wallClock += heartbeatTimeoutMs;
    vi.advanceTimersByTime(heartbeatTimeoutMs);

    expect(latestEngine().askedToStop).toBe(true);
    expect(supervisor.getSnapshot().matches('backingOff')).toBe(true);
  });

  it('removes its own server.json when asked to stop', (): void => {
    startSupervisor();
    latestEngine().send({ type: readyEngineEvent, port: 7337 });

    supervisor.send({ type: stopServerEvent });

    expect(existsSync(serverJsonPath())).toBe(false);
  });

  it('forgets crashes older than the crash window', (): void => {
    startSupervisor();

    for (let crash = 0; crash < maxCrashesInWindow - 1; crash++)
      crashAndWaitForRestart();
    keepRunningFor(crashWindowMs);

    expect(crashAndWaitForRestart()).toBe(backoffBaseMs);
    expect(supervisor.getSnapshot().value).toBe('starting');
  });

  it('still counts crashes from within the crash window', (): void => {
    startSupervisor();

    for (let crash = 0; crash < maxCrashesInWindow - 1; crash++)
      crashAndWaitForRestart();
    keepRunningFor(crashWindowMs / 2);
    crashLatestEngine();

    expect(supervisor.getSnapshot().value).toBe('failed');
  });

  it('leaves a server.json with another pid when it fails', (): void => {
    startSupervisor();
    writeOtherServerJson();

    for (let crash = 0; crash < maxCrashesInWindow - 1; crash++)
      crashAndWaitForRestart();
    crashLatestEngine();

    expect(supervisor.getSnapshot().value).toBe('failed');
    expect(readServerJson()).toEqual(otherServerAddress);
  });

  it('leaves a server.json with another pid when asked to stop', (): void => {
    startSupervisor();
    writeOtherServerJson();

    supervisor.send({ type: stopServerEvent });

    expect(supervisor.getSnapshot().value).toBe('stopping');
    expect(readServerJson()).toEqual(otherServerAddress);
  });
});
