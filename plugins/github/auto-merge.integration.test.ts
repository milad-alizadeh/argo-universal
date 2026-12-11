import { expect, it } from 'vitest';
import {
  attached,
  automationOf,
  mergeOf,
  pullOf12,
  refresh,
  repository,
  slow,
  tap,
} from './auto-merge-fixture';
import { openRepository } from './github-fixture-automation';
import { restart } from './journey-fixture';
import { openChanges } from './journey-watch-fixture';

const pullRequestId = 'PR_owner/repository#12';

it(
  'offers Auto-merge and Auto-fix off, and Auto-archive on, for an open pull request the Session attached',
  async () => {
    const run = await attached();

    expect(await automationOf(run)).toEqual({
      fix: { on: false, available: true },
      merge: { on: false, available: true },
      archive: { on: true, available: true },
    });
  },
  slow,
);

it(
  'turns on GitHub auto-merge with squash when a person ticks it, and shows it ticked after a restart',
  async () => {
    const run = await attached();

    await tap(run, { kind: 'merge', on: true });

    expect(run.github.autoMergeCalls()).toEqual([
      {
        kind: 'enable',
        pullRequestId,
        mergeMethod: 'SQUASH',
      },
    ]);
    expect(await mergeOf(run)).toEqual({ on: true, available: true });

    await restart(run);

    expect((await mergeOf(run)).on).toBe(true);
  },
  slow,
);

it(
  'turns GitHub auto-merge off when it is unticked',
  async () => {
    const run = await attached();

    await tap(run, { kind: 'merge', on: true });
    await tap(run, { kind: 'merge', on: false });

    expect(run.github.autoMergeCalls().map(({ kind }) => kind)).toEqual([
      'enable',
      'disable',
    ]);
    expect((await mergeOf(run)).on).toBe(false);
  },
  slow,
);

it(
  'uses the first method the repository allows, in the order squash, merge, rebase',
  async () => {
    const methods = [
      [{ allow_squash_merge: false }, 'MERGE'],
      [{ allow_squash_merge: false, allow_merge_commit: false }, 'REBASE'],
    ] as const;

    for (const [settings, method] of methods) {
      const run = await attached();

      run.github.repositories.set(repository, {
        ...openRepository,
        ...settings,
      });
      await tap(run, { kind: 'merge', on: true });

      expect(run.github.autoMergeCalls()[0]?.mergeMethod).toBe(method);
    }
  },
  slow,
);

it(
  'shows auto-merge ticked when it was turned on in GitHub itself, and unticked when it was turned off there',
  async () => {
    const run = await attached();

    pullOf12(run).auto_merge = { merge_method: 'merge' };
    await refresh(run);

    expect((await mergeOf(run)).on).toBe(true);
    expect(run.github.autoMergeCalls()).toEqual([]);

    pullOf12(run).auto_merge = null;
    await refresh(run);

    expect((await mergeOf(run)).on).toBe(false);
  },
  slow,
);

it(
  'keeps the PR visible in an open Workbench list when Auto-merge is switched off',
  async () => {
    const run = await attached();

    await tap(run, { kind: 'merge', on: true });

    const changes = openChanges(run);

    expect(await changes.next()).toMatchObject([
      { pullRequest: { number: 12 }, automation: { merge: { on: true } } },
    ]);

    const next = changes.next();

    await tap(run, { kind: 'merge', on: false });

    expect(await next).toMatchObject([
      { pullRequest: { number: 12 }, automation: { merge: { on: false } } },
    ]);
    await changes.close();
  },
  slow,
);

it(
  'asks GitHub again after turning auto-merge on or off, so the Change shows what GitHub now says',
  async () => {
    const run = await attached();

    for (const on of [true, false]) {
      await tap(run, { kind: 'merge', on });

      const calls = run.github.requests.map(({ path, body }) =>
        path === '/graphql' && body.includes('mutation') ? 'write' : path,
      );

      const written = calls.lastIndexOf('write');

      expect(written).toBeGreaterThanOrEqual(0);
      expect(calls.slice(written + 1)).toContain(
        '/repos/owner/repository/pulls/12',
      );
    }
  },
  slow,
);

it.each(['clean', 'has_hooks', 'unstable'])(
  'merges a pull request GitHub could merge now (%s), with the same method, when GitHub will not queue auto-merge on it',
  async (state) => {
    const run = await attached();

    pullOf12(run).mergeable_state = state;
    await tap(run, { kind: 'merge', on: true });

    expect(run.github.autoMergeCalls()).toEqual([
      {
        kind: 'enable',
        pullRequestId,
        mergeMethod: 'SQUASH',
      },
      {
        kind: 'merge',
        pullRequestId,
        mergeMethod: 'SQUASH',
      },
    ]);
    expect(pullOf12(run).merged).toBe(true);
  },
  slow,
);

it(
  'queues auto-merge on a pull request opened by someone else',
  async () => {
    const run = await attached();

    pullOf12(run).user = { login: 'someone-else' };

    await tap(run, { kind: 'merge', on: true });
    expect(run.github.autoMergeCalls()).toEqual([
      {
        kind: 'enable',
        pullRequestId,
        mergeMethod: 'SQUASH',
      },
    ]);
    expect(await mergeOf(run)).toEqual({ on: true, available: true });
  },
  slow,
);

it(
  'refuses auto-merge on a draft pull request opened by someone else',
  async () => {
    const run = await attached();

    pullOf12(run).user = { login: 'someone-else' };
    pullOf12(run).draft = true;
    await refresh(run);

    expect(await mergeOf(run)).toEqual({
      on: false,
      available: false,
      reason: "Draft pull requests can't auto-merge",
    });
  },
  slow,
);
