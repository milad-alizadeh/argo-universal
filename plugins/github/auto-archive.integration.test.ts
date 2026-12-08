import { expect, it } from 'vitest';
import { attachAgain } from './attach-again-fixture';
import {
  archiveOffer,
  end,
  outcomes,
  tapArchive,
} from './auto-archive-fixture';
import { watch } from './auto-fix-fixture';
import { attached, reference, slow } from './auto-merge-fixture';
import {
  archivedSessions,
  setTurn,
  setUncommitted,
} from './journey-archive-fixture';
import { detach, discover } from './journey-calls-fixture';
import { journey, restart, sessionId } from './journey-fixture';
import { changePull, attached as attachedAll } from './journey-watch-fixture';

// The Session opened pull request 12 from its branch, and discovery, Argo's at Turn end or the Agent's, attached it.
async function discovered(
  change?: Parameters<typeof changePull>[2],
): Promise<Awaited<ReturnType<typeof journey>>> {
  const run = await journey();

  if (change) changePull(run, 12, change);
  expect(await discover(run)).toMatchObject({ result: 'found' });

  return run;
}

it(
  'turns itself on for a pull request the Session opened, so the Session archives once it merges',
  async () => {
    const run = await discovered();

    expect(await archiveOffer(run)).toEqual({ on: true, available: true });

    await watch(run);
    expect(archivedSessions(run)).toEqual([]);

    end(run, 12, 'merged');
    await watch(run);
    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);

it(
  'stays off for a pull request someone else opened on the branch',
  async () => {
    const run = await discovered({ user: { login: 'someone-else' } });

    expect(await archiveOffer(run)).toEqual({ on: false, available: true });
  },
  slow,
);

it(
  'stays off for a pull request already Merged when it is found, so the Session is not archived at once',
  async () => {
    const run = await discovered({ state: 'closed', merged: true });

    expect(await archiveOffer(run)).toEqual({ on: false, available: true });
    await watch(run);
    expect(archivedSessions(run)).toEqual([]);
  },
  slow,
);

it(
  'keeps the person turning it off when discovery runs again',
  async () => {
    const run = await discovered();

    await tapArchive(run, false);
    await discover(run);
    expect(await archiveOffer(run)).toEqual({ on: false, available: true });

    end(run, 12, 'merged');
    await watch(run);
    expect(archivedSessions(run)).toEqual([]);
  },
  slow,
);

it(
  'is off for a pull request attached by its reference, and archives nothing when it merges',
  async () => {
    const run = await attached();

    end(run, 12, 'merged');
    await watch(run);

    expect(archivedSessions(run)).toEqual([]);
    expect(await archiveOffer(run)).toEqual({ on: false, available: true });
  },
  slow,
);

for (const how of outcomes)
  it(
    `archives the Session once its pull request is ${how}, with no App connected`,
    async () => {
      const run = await attached();

      await tapArchive(run, true);
      expect(await archiveOffer(run)).toEqual({ on: true, available: true });

      await watch(run);
      expect(archivedSessions(run)).toEqual([]);

      end(run, 12, how);
      await watch(run);
      await watch(run);

      expect(archivedSessions(run)).toEqual([sessionId]);
    },
    slow,
  );

it(
  'keeps its choice across a restart and forgets it when the pull request is detached',
  async () => {
    const run = await attached();

    await tapArchive(run, true);
    await restart(run);
    expect((await archiveOffer(run)).on).toBe(true);

    await detach(run, reference);
    await attachAgain(run, reference);
    expect(await archiveOffer(run)).toEqual({ on: false, available: true });

    end(run, 12, 'merged');
    await watch(run);
    expect(archivedSessions(run)).toEqual([]);
  },
  slow,
);

it(
  'waits while another Change of the Session is Open, then archives on a later Watch',
  async () => {
    const run = await attachedAll(12, 13);

    await tapArchive(run, true);
    end(run, 12, 'merged');
    await watch(run);
    expect(archivedSessions(run)).toEqual([]);

    end(run, 13, 'closed');
    await watch(run);
    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);

it(
  'waits while a Turn runs, then archives on a later Watch',
  async () => {
    const run = await attached();

    await tapArchive(run, true);
    end(run, 12, 'merged');
    setTurn(run, sessionId, true);
    await watch(run);
    expect(archivedSessions(run)).toEqual([]);
    expect((await archiveOffer(run)).on).toBe(true);

    setTurn(run, sessionId, false);
    await watch(run);
    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);

it(
  'waits while the Checkout has uncommitted files, then archives on a later Watch',
  async () => {
    const run = await attached();

    await tapArchive(run, true);
    end(run, 12, 'merged');
    setUncommitted(run, sessionId, true);
    await watch(run);
    expect(archivedSessions(run)).toEqual([]);
    expect((await archiveOffer(run)).on).toBe(true);

    setUncommitted(run, sessionId, false);
    await watch(run);
    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);

it(
  'archives once, and turns itself off for the Session it archived',
  async () => {
    const run = await attached();

    await tapArchive(run, true);
    end(run, 12, 'merged');
    await watch(run);
    await watch(run);

    expect(archivedSessions(run)).toEqual([sessionId]);
    expect((await archiveOffer(run)).on).toBe(false);
  },
  slow,
);

it(
  'never archives on a failed read',
  async () => {
    const run = await attached();

    await tapArchive(run, true);
    end(run, 12, 'merged');
    await archiveOffer(run);
    run.github.failWith.status = 500;
    await watch(run);

    expect(archivedSessions(run)).toEqual([]);
    expect((await archiveOffer(run)).on).toBe(true);

    run.github.failWith.status = null;
    await watch(run);
    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);

it(
  'forgets its choice for a Session that no longer exists',
  async () => {
    const run = await attached();
    const home = { ...run.sessions[sessionId] };

    await tapArchive(run, true);
    Reflect.deleteProperty(run.sessions, sessionId);
    end(run, 12, 'merged');
    await watch(run);

    // Were the choice kept, the Session coming back would be archived by the next Watch.
    run.sessions[sessionId] = home;
    await watch(run);

    expect(archivedSessions(run)).toEqual([]);
  },
  slow,
);
