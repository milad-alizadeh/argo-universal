import { expect, it } from 'vitest';
import { pullOf } from './github-fixture';
import type { FixturePull } from './github-fixture-types';
import { attach, comparisonOf } from './journey-calls-fixture';
import { journey, type Journey } from './journey-fixture';

const slow = 30_000;

const repository = 'owner/repository';

const feature = 'feature/a11y';

const intoBranch = (ref: string): Pick<FixturePull, 'base'> => ({
  base: { ref, repo: { full_name: repository } },
});

const named = (branch: string): object[] => [
  { pluginId: 'github', item: { branch } },
];

async function attached(
  run: Journey,
  numbers: readonly number[],
): Promise<void> {
  for (const number of numbers) await attach(run, `#${number}`);
}

it(
  "names the attached pull request's base branch, read from what attach kept",
  async () => {
    const run = await journey();

    run.github.pulls.set(...pullOf(repository, 1, intoBranch(feature)));
    await attached(run, [1]);

    const reads = run.github.requests.length;

    expect(await comparisonOf(run)).toEqual(named(feature));
    // Argo asks whenever it reads the Session's Changes, so the answer never reads GitHub (ADR-0052).
    expect(run.github.requests.length).toBe(reads);
  },
  slow,
);

it(
  'names nothing for a Session with no pull request attached',
  async () => {
    const run = await journey();

    expect(await comparisonOf(run)).toEqual([]);
  },
  slow,
);

it(
  'names the open pull request when several are attached',
  async () => {
    const run = await journey();

    run.github.pulls.set(
      ...pullOf(repository, 1, {
        ...intoBranch('main'),
        state: 'closed',
        merged: true,
      }),
    );
    run.github.pulls.set(...pullOf(repository, 2, intoBranch(feature)));
    run.github.pulls.set(
      ...pullOf(repository, 3, { ...intoBranch('release'), state: 'closed' }),
    );
    await attached(run, [1, 2, 3]);

    expect(await comparisonOf(run)).toEqual(named(feature));
  },
  slow,
);

const merged = (ref: string, mergedAt: string): Partial<FixturePull> => ({
  ...intoBranch(ref),
  state: 'closed',
  merged: true,
  merged_at: mergedAt,
});

it(
  'names the most recently merged pull request when none is open',
  async () => {
    const run = await journey();

    run.github.pulls.set(
      ...pullOf(repository, 1, merged(feature, '2026-12-05T10:00:00Z')),
    );
    run.github.pulls.set(
      ...pullOf(repository, 2, merged('main', '2026-12-01T10:00:00Z')),
    );
    run.github.pulls.set(
      ...pullOf(repository, 3, { ...intoBranch('release'), state: 'closed' }),
    );
    await attached(run, [1, 2, 3]);

    expect(await comparisonOf(run)).toEqual(named(feature));
  },
  slow,
);

it(
  'names nothing when every attached pull request was closed without merging',
  async () => {
    const run = await journey();

    run.github.pulls.set(
      ...pullOf(repository, 1, { ...intoBranch(feature), state: 'closed' }),
    );
    await attached(run, [1]);

    expect(await comparisonOf(run)).toEqual([]);
  },
  slow,
);
