import { expect, it } from 'vitest';
import { sha } from './github-fixture';
import { changesOf } from './journey-calls-fixture';
import {
  attached,
  changePull,
  refreshed,
  repository,
} from './journey-watch-fixture';

const slow = 60_000;

const wait = 10_000;

const forbidden = 403;

// GitHub's answer once the REST `core` limit is spent; GraphQL keeps its own limit.
const coreSpent = {
  status: forbidden,
  message: 'API rate limit exceeded for user ID 1.',
  headers: {
    'x-ratelimit-limit': '5000',
    'x-ratelimit-remaining': '0',
    'x-ratelimit-reset': '4000000000',
    'x-ratelimit-resource': 'core',
  },
};

it(
  'reads a pull request and its Checks through GraphQL while the REST limit is spent, so its Change still updates',
  async () => {
    const run = await attached(1);

    run.github.checks.set(`${repository}@${sha}`, [
      { name: 'build', status: 'in_progress', conclusion: null },
    ]);
    await refreshed(run);

    Object.assign(run.github.failWith, coreSpent);
    changePull(run, 1, { title: 'Renamed', draft: true });
    run.github.checks.set(`${repository}@${sha}`, [
      { name: 'build', status: 'completed', conclusion: 'failure' },
    ]);
    await refreshed(run);

    await expect
      .poll(() => changesOf(run), { timeout: wait })
      .toMatchObject([
        {
          title: 'Renamed',
          draft: true,
          checks: [{ name: 'build', state: 'failed' }],
        },
      ]);
    expect((await changesOf(run))[0]).not.toHaveProperty('stale');
    expect(
      run.github.requests.filter(({ path }) => path === '/graphql'),
    ).not.toHaveLength(0);
  },
  slow,
);
