import { expect, it } from 'vitest';
import { end, tapArchive } from './auto-archive-fixture';
import { watch } from './auto-fix-fixture';
import { set } from './auto-merge-fixture';
import { archivedSessions } from './journey-archive-fixture';
import { caller, rowSlot, type Journey } from './journey-fixture';
import {
  attachedByPerson,
  changePull,
  openChanges,
  refreshed,
  tick,
} from './journey-watch-fixture';

const slow = 60_000;

// Every call the Plugin made to GitHub's API, REST and GraphQL alike.
const apiCalls = (run: Journey): string[] =>
  run.github.requests
    .filter(({ host }) => host === 'api.github.com')
    .map(({ path }) => path);

const pullCalls = (run: Journey, number: number): string[] =>
  apiCalls(run).filter((path) =>
    path.startsWith(`/repos/owner/repository/pulls/${number}`),
  );

// A sidebar can draw many Sessions; their rows show what is kept and leave GitHub to the open Session and the Watch.
it(
  'asks GitHub nothing for a Session row however long it stays drawn',
  async () => {
    const run = await attachedByPerson(12);
    const row = openChanges(run, caller, rowSlot);

    expect(await row.next()).toMatchObject([{ change: { stage: 'open' } }]);
    // The App keeps reading the list, as its subscription does, so each tick asks the Plugin again.
    row.next().catch(() => {});
    await run.test.settled();

    const before = apiCalls(run).length;

    changePull(run, 12, { state: 'closed', merged: true });

    for (let index = 0; index < 4; index += 1) {
      await tick(run);
      await run.test.settled();
    }

    expect(apiCalls(run).length).toBe(before);
  },
  slow,
);

// GraphQL is never answered 304, so reading auto-merge through it cost the rate limit on every refresh.
it(
  'reads an open pull request’s auto-merge without GraphQL',
  async () => {
    const run = await attachedByPerson(12);
    const changes = openChanges(run);

    await changes.next();
    changes.next().catch(() => {});

    for (let index = 0; index < 3; index += 1) {
      await tick(run);
      await run.test.settled();
    }

    expect(apiCalls(run).filter((path) => path === '/graphql')).toEqual([]);
  },
  slow,
);

// The Watch reads the pull request with Auto-fix on; the Session's other pull requests wait for its Changes to open.
it(
  'reads only the pull request with Auto-fix on when the Watch runs',
  async () => {
    const run = await attachedByPerson(12, 13);

    await set(run, { kind: 'fix', on: true });

    const before13 = pullCalls(run, 13).length;
    const before12 = pullCalls(run, 12).length;

    await watch(run);

    expect(pullCalls(run, 12).length).toBeGreaterThan(before12);
    expect(pullCalls(run, 13).length).toBe(before13);
  },
  slow,
);

// A Closed pull request can be reopened, so Auto-archive reads it again rather than trusting what it last kept.
it(
  'leaves a Session unarchived when another pull request it kept as Closed was reopened on GitHub',
  async () => {
    const run = await attachedByPerson(12, 13);

    end(run, 13, 'closed');
    await refreshed(run);
    await tapArchive(run, true);

    changePull(run, 13, {});
    end(run, 12, 'merged');
    await watch(run);
    await watch(run);

    expect(archivedSessions(run)).toEqual([]);
  },
  slow,
);
