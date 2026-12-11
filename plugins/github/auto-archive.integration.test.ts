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
import { attachAsPerson, detach, discover } from './journey-calls-fixture';
import { journey, restart, sessionId } from './journey-fixture';
import { attached as attachedAll } from './journey-watch-fixture';

it(
  'is on for a pull request the Session attached itself, and archives the Session once it is merged',
  async () => {
    const run = await attached();

    expect(await archiveOffer(run)).toEqual({ on: true, available: true });

    end(run, 12, 'merged');
    await watch(run);

    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);

it(
  "is on for a pull request discovery finds on the Session's branch",
  async () => {
    const run = await journey();

    await discover(run);

    expect(await archiveOffer(run)).toEqual({ on: true, available: true });
  },
  slow,
);

it(
  'auto-archives a Session for a pull request opened by someone else after discovery and merge',
  async () => {
    const run = await journey();
    const pull = run.github.pulls.get(reference);

    if (!pull) throw new Error('expected pull 12');

    pull.user = { login: 'someone-else' };

    await discover(run);
    expect(await archiveOffer(run)).toEqual({ on: true, available: true });

    end(run, 12, 'merged');
    setUncommitted(run, sessionId, true);
    await watch(run);
    expect(archivedSessions(run)).toEqual([]);

    setUncommitted(run, sessionId, false);
    await watch(run);
    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);

it(
  'stays off for a pull request a person attached',
  async () => {
    const run = await journey();

    await attachAsPerson(run, reference);
    end(run, 12, 'merged');
    await watch(run);

    expect(archivedSessions(run)).toEqual([]);
    expect(await archiveOffer(run)).toEqual({ on: false, available: true });
  },
  slow,
);

it(
  'keeps it off once turned off, when discovery finds the pull request again',
  async () => {
    const run = await attached();

    await tapArchive(run, false);
    await discover(run);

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
