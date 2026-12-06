import { expect, it } from 'vitest';
import { reviewComments, texts, watch } from './auto-fix-fixture';
import { set } from './auto-merge-fixture';
import { headFrom, pullOf } from './github-fixture';
import { attach, discover } from './journey-calls-fixture';
import { journey, type Journey } from './journey-fixture';

const slow = 60_000;

const forbidden = 403;

const reference = 'owner/repository#12';

const upstream = 'upstream/repository';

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

const spendRest = (run: Journey): void =>
  void Object.assign(run.github.failWith, coreSpent);

const graphqlCalls = (run: Journey): number =>
  run.github.requests.filter(({ path }) => path === '/graphql').length;

it(
  "discovers the Session's pull request through GraphQL while the REST limit is spent",
  async () => {
    const run = await journey();

    spendRest(run);

    expect(await discover(run)).toEqual({
      result: 'found',
      pullRequests: [{ repository: 'owner/repository', number: 12 }],
    });
    expect(graphqlCalls(run)).toBeGreaterThan(0);
  },
  slow,
);

it(
  "discovers a fork's pull request on its upstream through GraphQL while the REST limit is spent",
  async () => {
    const run = await journey();

    const [key, pull] = pullOf(upstream, 4, {
      head: headFrom('owner', 'feature-12'),
    });

    run.github.pulls.set(key, pull);
    run.github.parents.set('owner/repository', upstream);
    spendRest(run);

    expect(await discover(run)).toMatchObject({
      result: 'found',
      pullRequests: expect.arrayContaining([
        { repository: upstream, number: 4 },
      ]),
    });
  },
  slow,
);

it(
  'attaches a pull request through GraphQL while the REST limit is spent',
  async () => {
    const run = await journey();

    spendRest(run);
    await attach(run, reference);

    expect(graphqlCalls(run)).toBeGreaterThan(0);
  },
  slow,
);

it(
  'turns Auto-fix on while the REST limit is spent',
  async () => {
    const run = await journey();

    await attach(run, reference);
    spendRest(run);

    await expect(set(run, { kind: 'fix', on: true })).resolves.toBeDefined();
  },
  slow,
);

it(
  'turns Auto-merge on, reading the merge settings through GraphQL, while the REST limit is spent',
  async () => {
    const run = await journey();

    await attach(run, reference);
    spendRest(run);

    await expect(set(run, { kind: 'merge', on: true })).resolves.toBeDefined();
  },
  slow,
);

it(
  'prompts a trusted review comment, read through GraphQL, while the REST limit is spent',
  async () => {
    const run = await journey();

    await attach(run, reference);
    spendRest(run);
    reviewComments(
      run,
      { id: 1, path: 'src/app.ts', line: 14, body: 'Rename this.' },
      {
        id: 2,
        path: 'src/app.ts',
        line: 20,
        body: 'From a bot.',
        user: { login: 'ci[bot]', type: 'Bot' },
        author_association: 'NONE',
      },
    );
    await set(run, { kind: 'fix', on: true });
    await watch(run);

    expect(texts(run)).toEqual([
      expect.stringMatching(/Rename this\.[\s\S]*From a bot\./),
    ]);
  },
  slow,
);
