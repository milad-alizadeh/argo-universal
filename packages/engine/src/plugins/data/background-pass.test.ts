import { expect, it } from 'vitest';
import type { PluginClock } from '../clock';
import {
  BackgroundPass,
  type BackgroundEntry,
  type BackgroundServices,
} from './background-pass';
import { PluginBackground } from './plugin-background';
import { backgroundBudgetMs } from './query-intervals';

type Timer = { at: number; run: () => void };

// A clock that moves only when told, so a pass's budget and interval are exact.
function steppedClock(): PluginClock & { advance: (ms: number) => void } {
  let now = 0;
  const timers = new Set<Timer>();

  return {
    now: () => now,
    delay: () => Promise.resolve(),
    schedule: (run, ms) => {
      const timer = { at: now + ms, run };

      timers.add(timer);

      return () => timers.delete(timer);
    },
    advance: (ms) => {
      now += ms;

      for (const timer of [...timers].sort((a, b) => a.at - b.at))
        if (timer.at <= now && timers.delete(timer)) timer.run();
    },
  };
}

// Counts no work in flight, as the passes these tests watch need none counted.
const passThrough = <T>(call: () => Promise<T>): Promise<T> => call();

const tick = async (): Promise<void> => {
  for (let n = 0; n < 10; n += 1) await Promise.resolve();
};

it('never has two loads in flight while a Watch overruns its budget', async () => {
  const clock = steppedClock();
  const lines: string[] = [];
  const finishes: (() => void)[] = [];
  let inFlight = 0;
  let peak = 0;
  let started = 0;

  const draws: BackgroundServices['draws'] = {
    load: (): Promise<{ ok: true }> => {
      started += 1;
      inFlight += 1;
      peak = Math.max(peak, inFlight);

      return new Promise((resolve) => {
        finishes.push(() => {
          inFlight -= 1;
          resolve({ ok: true });
        });
      });
    },
  };

  const services: BackgroundServices & {
    enter: () => Promise<() => void>;
  } = {
    clock,
    log: (line) => lines.push(line),
    kind: 'watch',
    draws,
    projectRemoved: () => {},
    replyCounts: (): undefined => {},
    during: passThrough,
    enter: () => Promise.resolve(() => {}),
  };

  const entry: BackgroundEntry = {
    pluginId: 'github',
    declaration: { path: '/', interval: 60_000 },
    activate: () => Promise.resolve(),
  };

  new BackgroundPass(entry, 'project-1', services).start();
  await tick();

  clock.advance(backgroundBudgetMs);
  await tick();
  expect(lines.some((line) => line.includes('reached'))).toBe(true);

  // The interval passes many times over while the first load still runs.
  clock.advance(10 * 60_000);
  await tick();

  expect(started).toBe(1);
  expect(peak).toBe(1);

  finishes[0]?.();
  await tick();
  clock.advance(60_000);
  await tick();

  expect(started).toBe(2);
  expect(peak).toBe(1);
});

it('lets another Project’s pass start once the first have overrun their budget', async () => {
  const clock = steppedClock();
  const loaded: string[] = [];

  const background = new PluginBackground({
    clock,
    log: (): void => {},
    kind: 'watch',
    projectRemoved: (): void => {},
    replyCounts: (): undefined => undefined,
    during: passThrough,
    // Every load waits on its Plugin and never answers.
    draws: {
      load: (_pluginId, { projectId }): Promise<never> => {
        loaded.push(projectId);

        return new Promise<never>(() => {});
      },
    },
  });

  background.configure('github', { path: '/', interval: 60_000 }, () =>
    Promise.resolve(),
  );
  // More Projects than the gate lets run at once.
  background.syncProjects(['p1', 'p2', 'p3', 'p4', 'p5']);
  await tick();
  expect(loaded).toHaveLength(4);

  clock.advance(backgroundBudgetMs);
  await tick();

  expect(loaded).toContain('p5');
  background.close();
});

it('says what each Watch pass cost: the replies that spent a rate limit and the 304s that did not', async () => {
  const clock = steppedClock();
  const lines: string[] = [];
  const counts = { paid: 3, free: 10 };

  const services: BackgroundServices & {
    enter: () => Promise<() => void>;
  } = {
    clock,
    log: (line) => lines.push(line),
    kind: 'watch',
    draws: {
      load: (): Promise<{ ok: true }> => {
        counts.paid += 2;
        counts.free += 5;

        return Promise.resolve({ ok: true });
      },
    },
    projectRemoved: () => {},
    replyCounts: () => ({ ...counts }),
    during: passThrough,
    enter: () => Promise.resolve(() => {}),
  };

  const entry: BackgroundEntry = {
    pluginId: 'github',
    declaration: { path: '/', interval: 60_000 },
    activate: () => Promise.resolve(),
  };

  new BackgroundPass(entry, 'project-1', services).start();
  await tick();

  expect(lines).toContain(
    'Plugin github: watch cost 2 paid, 5 free (304) (Project project-1)',
  );
});

/*
 * A test's `settled()` waits for the work in flight, and a pass is work from its tick until its next tick is
 * scheduled: one that ended out of sight would let a test count its end as the next tick's.
 */
it('counts a pass as work in flight until its next tick is scheduled', async () => {
  const clock = steppedClock();
  // Longer than the budget, so the budget's reminder is never taken for the next tick.
  const intervalMs = 120_000;
  const finishes: (() => void)[] = [];
  let inFlight = 0;
  let loads = 0;
  // Next ticks scheduled, and how many were when the pass stopped counting as work.
  let ticks = 0;
  let ticksAtEnd = 0;

  const services: BackgroundServices & {
    enter: () => Promise<() => void>;
  } = {
    clock: {
      ...clock,
      schedule: (run, ms) => {
        if (ms === intervalMs) ticks += 1;

        return clock.schedule(run, ms);
      },
    },
    log: (): void => {},
    kind: 'watch',
    draws: {
      load: (): Promise<{ ok: true }> => {
        loads += 1;

        return new Promise((resolve) =>
          finishes.push(() => resolve({ ok: true })),
        );
      },
    },
    projectRemoved: () => {},
    replyCounts: (): undefined => {},
    during: async <T>(call: () => Promise<T>): Promise<T> => {
      inFlight += 1;

      try {
        return await call();
      } finally {
        inFlight -= 1;
        ticksAtEnd = ticks;
      }
    },
    enter: () => Promise.resolve(() => {}),
  };

  const entry: BackgroundEntry = {
    pluginId: 'github',
    declaration: { path: '/', interval: intervalMs },
    activate: () => Promise.resolve(),
  };

  new BackgroundPass(entry, 'project-1', services).start();
  await tick();
  expect(inFlight).toBe(1);

  finishes[0]?.();
  await tick();
  expect(inFlight).toBe(0);
  expect(ticksAtEnd).toBe(1);

  clock.advance(intervalMs);
  await tick();
  expect(loads).toBe(2);
  expect(inFlight).toBe(1);
});
