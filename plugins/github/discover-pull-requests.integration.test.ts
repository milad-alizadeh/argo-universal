import { expect, it } from 'vitest';
import { headFrom, pullOf } from './github-fixture';
import type { FixturePull } from './github-fixture-types';
import {
  attach,
  changesOf,
  discover,
  switchBranch,
  untilChanges,
  watchChanges,
} from './journey-calls-fixture';
import { caller, journey, type Journey } from './journey-fixture';

const slow = 30_000;

// What Argo's own `github.discover` does when a Turn ends: it looks only while the Session has no pull request.
const discoverUnlessAttached = ({
  test,
}: Journey): ReturnType<Journey['test']['operations']['run']> =>
  test.operations.run({
    name: 'discover',
    params: { unlessAttached: true },
    caller,
  });

const own = 'github:owner/repository#12';

const ownRepository = 'owner/repository';

const laterBranch = 'feature-20';

const upstream = 'upstream/repository';

const ownReference = { repository: ownRepository, number: 12 };

const proposedUpstream = (
  number: number,
  owner: string,
): [string, FixturePull] =>
  pullOf(upstream, number, { head: headFrom(owner, 'feature-12') });

it(
  "attaches the pull requests of the Session's branch and shows them as soon as it runs",
  async () => {
    const run = await journey();
    const redraws = watchChanges(run);

    expect(await untilChanges(redraws, 0)).toEqual([]);
    expect(await discover(run)).toEqual({
      result: 'found',
      pullRequests: [ownReference],
    });
    expect(await untilChanges(redraws, 1)).toMatchObject([
      { id: own, stage: 'open' },
    ]);
  },
  slow,
);

it(
  'discovers the same pull request once however often it runs, and only ever reads GitHub',
  async () => {
    const run = await journey();
    const first = await discover(run);

    expect(await discover(run)).toEqual(first);
    await attach(run, 'owner/repository#12');

    expect(await changesOf(run)).toMatchObject([{ id: own }]);
    expect(
      run.github.requests
        .filter(({ host }) => host === 'api.github.com')
        .map(({ method }) => method),
    ).toEqual(expect.arrayContaining(['GET']));
    expect(
      run.github.requests
        .filter(({ host }) => host === 'api.github.com')
        // GitHub's GraphQL answers its reads over POST; only a mutation would be a write.
        .every(
          ({ method, body }) => method === 'GET' || !body.includes('mutation'),
        ),
    ).toBe(true);
    expect(run.github.listReads()[0]?.path).toContain('state=all');
  },
  slow,
);

it(
  'keeps earlier pull requests, merged ones too, after the branch switches',
  async () => {
    const run = await journey();

    const merged = pullOf(ownRepository, 20, {
      state: 'closed',
      merged: true,
      head: headFrom('owner', laterBranch),
    });

    const abandoned = pullOf(ownRepository, 21, {
      state: 'closed',
      head: headFrom('owner', laterBranch),
    });

    run.github.pulls.set(...merged);
    run.github.pulls.set(...abandoned);
    await discover(run);
    switchBranch(run, laterBranch);
    await discover(run);
    switchBranch(run, 'no-pull-request-here');

    expect(await discover(run)).toMatchObject({ result: 'no-match' });
    expect(await changesOf(run)).toMatchObject([
      { id: own, stage: 'open' },
      { id: 'github:owner/repository#20', stage: 'merged' },
      { id: 'github:owner/repository#21', stage: 'closed' },
    ]);
  },
  slow,
);

it(
  "finds a fork's pull request in the repository it targets, apart from a same-named branch of another fork",
  async () => {
    const run = await journey();

    run.github.parents.set(ownRepository, upstream);
    run.github.pulls.set(...proposedUpstream(7, 'owner'));
    run.github.pulls.set(...proposedUpstream(8, 'other'));
    run.github.pulls.set(...proposedUpstream(9, 'other'));
    run.github.pulls.set(...proposedUpstream(12, 'owner'));

    expect(await discover(run)).toEqual({
      result: 'found',
      pullRequests: [
        ownReference,
        { repository: upstream, number: 7 },
        { repository: upstream, number: 12 },
      ],
    });
    expect(await changesOf(run)).toMatchObject([
      { id: own },
      { id: 'github:upstream/repository#7' },
      { id: 'github:upstream/repository#12' },
    ]);
  },
  slow,
);

it(
  'looks at Turn end only while the Session has no pull request, and never reads GitHub once it has one',
  async () => {
    const run = await journey();

    expect(await discoverUnlessAttached(run)).toEqual({
      result: 'found',
      pullRequests: [ownReference],
    });

    const reads = run.github.requests.length;

    expect(await discoverUnlessAttached(run)).toEqual({ result: 'attached' });
    expect(run.github.requests).toHaveLength(reads);
    expect(await changesOf(run)).toMatchObject([{ id: own }]);
  },
  slow,
);

// A pull request merging the origin's `branch` into another of its branches: never a Session's work when `branch` is the default.
const mergedBack = (number: number, branch: string): [string, FixturePull] =>
  pullOf(ownRepository, number, {
    state: 'closed',
    merged: true,
    head: headFrom('owner', branch),
  });

it(
  "attaches nothing on the origin's default branch, whatever pull requests come from it",
  async () => {
    const run = await journey();

    run.github.defaultBranches.set(ownRepository, 'trunk');
    run.github.pulls.set(...mergedBack(30, 'trunk'));
    run.github.pulls.set(...mergedBack(31, 'trunk'));
    switchBranch(run, 'trunk');

    expect(await discoverUnlessAttached(run)).toEqual({
      result: 'no-match',
      branch: 'trunk',
      repositories: [],
    });
    expect(run.github.listReads()).toEqual([]);
    expect(await changesOf(run)).toEqual([]);
  },
  slow,
);

it(
  "still finds a fork's pull request from its default branch in the repository it was forked from",
  async () => {
    const run = await journey();

    run.github.parents.set(ownRepository, upstream);
    run.github.pulls.set(...mergedBack(32, 'main'));
    run.github.pulls.set(
      ...pullOf(upstream, 40, { head: headFrom('owner', 'main') }),
    );
    switchBranch(run, 'main');

    expect(await discover(run)).toEqual({
      result: 'found',
      pullRequests: [{ repository: upstream, number: 40 }],
    });
  },
  slow,
);
