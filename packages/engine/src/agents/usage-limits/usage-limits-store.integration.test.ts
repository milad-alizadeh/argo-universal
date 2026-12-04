import type { AgentUsageLimits, UsageLimit } from '@repo/contracts';
import { expect, it, onTestFinished } from 'vitest';
import { openTestDatabase } from '#mocks/database';
import { writeJobs } from '../../storage';
import { UsageLimits } from './usage-limits';

const subject = { agent: 'agent-1' };

const limit = (
  id: string,
  used: number,
  observedAt = '2026-11-18T10:00:00.000Z',
): UsageLimit => ({
  id,
  label: id,
  capacity: 'available',
  measure: { kind: 'fraction', used },
  observed: 'admission',
  observedAt,
});

// Usage limits over a migrated database that commits each job at once.
const openLimits = (): UsageLimits => {
  const storage = openTestDatabase();
  const { database } = storage;
  onTestFinished(() => storage.remove());

  database.$client.exec(
    "INSERT INTO agent_servers (id) VALUES ('agent-1'), ('agent-2')",
  );

  return new UsageLimits({
    database: () => database,
    write: (job) => Promise.resolve(writeJobs(database, [job])),
  });
};

const watch = (limits: UsageLimits): AgentUsageLimits[] => {
  const watching = new AbortController();
  onTestFinished(() => watching.abort());
  const seen: AgentUsageLimits[] = [];

  void (async (): Promise<void> => {
    for await (const change of limits.watch(subject, watching.signal))
      seen.push(change);
  })();

  return seen;
};

it('keeps the newest reading of each limit and the others beside it', () => {
  const limits = openLimits();

  limits.publish(subject, [limit('five_hour', 0.2)]);
  limits.publish(subject, [limit('seven_day', 0.1)]);
  limits.publish(subject, [limit('five_hour', 0.5)]);

  expect(limits.read(subject)).toEqual({
    limits: [limit('five_hour', 0.5), limit('seven_day', 0.1)],
  });
});

it('keeps each Agent apart', () => {
  const limits = openLimits();

  limits.publish(subject, [limit('five_hour', 0.2)]);

  expect(limits.read({ agent: 'agent-2' })).toEqual({ limits: [] });
});

it('tells watchers of a change but not of the same values read again', async () => {
  const limits = openLimits();
  const seen = watch(limits);
  await Promise.resolve();

  limits.publish(subject, [limit('five_hour', 0.2)]);
  limits.publish(subject, [
    limit('five_hour', 0.2, '2026-11-18T10:05:00.000Z'),
  ]);
  limits.publish(subject, [limit('five_hour', 0.3)]);
  limits.publish({ agent: 'agent-2' }, [limit('five_hour', 0.9)]);

  await expect
    .poll(() => seen)
    .toEqual([
      { limits: [limit('five_hour', 0.2)] },
      { limits: [limit('five_hour', 0.3)] },
    ]);
});

it('drops omitted account windows and keeps limits received from ACP', async () => {
  const limits = openLimits();
  const seen = watch(limits);
  await Promise.resolve();

  const weekly = limit('seven_day', 0.5);
  const extra = limit('monthly_extra_usage', 0.2);
  limits.publish(subject, [limit('seven_day', 0.6)]);
  void limits.publishAccount(subject, [weekly, extra]);
  void limits.publishAccount(subject, []);

  await expect
    .poll(() => seen.at(-1))
    .toEqual({
      limits: [limit('seven_day', 0.6)],
    });
});

it('keeps an account percentage when a later ACP update has no usage figure', () => {
  const limits = openLimits();
  const weekly = limit('seven_day', 0.5);

  void limits.publishAccount(subject, [weekly]);
  limits.publish(subject, [
    {
      ...weekly,
      observedAt: '2026-11-18T10:01:00.000Z',
      measure: { kind: 'none' },
    },
  ]);

  expect(limits.read(subject).limits[0]?.measure).toEqual(weekly.measure);
});
