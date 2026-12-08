import { expect, it } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import { ArchivedCheckoutSweep } from './archived-checkout-sweep';

type Recovery = NonNullable<
  ConstructorParameters<typeof ArchivedCheckoutSweep>[0]['recover']
>;

// A backlog of archived Checkouts whose removal ends only when the sweep is told to stop.
const slowBacklog =
  (settled: (archivedBefore: number | undefined) => void): Recovery =>
  (_database, options): Promise<void> =>
    new Promise<void>((resolve) => {
      settled(options?.archivedBefore);
      options?.signal?.addEventListener('abort', () => resolve());
    });

const noop = (): void => {};

it('returns from the restart pass at once, taking archives still in their settle window', async () => {
  const host = await startEngineTestHost({});
  const seen: (number | undefined)[] = [];

  const sweep = new ArchivedCheckoutSweep({
    database: host.database,
    recover: slowBacklog((archivedBefore) => seen.push(archivedBefore)),
  });

  sweep.start();
  expect(seen).toEqual([undefined]);
  await sweep.close();
  await host.stop();
});

it('abandons a backlog promptly when the Engine shuts down mid-sweep', async () => {
  const host = await startEngineTestHost({});

  const sweep = new ArchivedCheckoutSweep({
    database: host.database,
    recover: slowBacklog(noop),
  });

  sweep.start();

  const started = Date.now();

  await sweep.close();
  expect(Date.now() - started).toBeLessThan(1_000);
  await host.stop();
});

it('keeps the settle window for the hourly sweep', async () => {
  const host = await startEngineTestHost({});
  const seen: (number | undefined)[] = [];

  const sweep = new ArchivedCheckoutSweep({
    database: host.database,
    now: (): number => 1_000_000,
    recover: (_database, options): Promise<void> => {
      seen.push(options?.archivedBefore);

      return Promise.resolve();
    },
  });

  await sweep.sweep();
  await sweep.close();
  expect(seen).toEqual([400_000]);
  await host.stop();
});
