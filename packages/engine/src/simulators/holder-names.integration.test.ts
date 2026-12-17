import { expect, it, onTestFinished } from 'vitest';
import { insertSession, openTestDatabase } from '#mocks/database';
import { sessionHolderNames, sessionLeaseOwners } from './holder-names';

const worktree = '/project/worktree';

const checkout = { projectId: 'project-1', checkoutPath: worktree };

function names(): ReturnType<typeof sessionHolderNames> {
  const { database, remove } = openTestDatabase({ id: 'other' });
  onTestFinished(remove);

  insertSession(database, {
    id: 'older',
    title: 'Older work',
    checkoutPath: worktree,
    activityAt: 10,
  });
  insertSession(database, {
    id: 'newer',
    title: 'Fix onboarding dots',
    checkoutPath: worktree,
    activityAt: 20,
  });
  insertSession(database, {
    id: 'archived',
    title: 'Archived work',
    checkoutPath: worktree,
    activityAt: 30,
    archivedAt: 1,
  });
  insertSession(database, {
    id: 'untitled',
    title: '',
    checkoutPath: '/project/blank',
    activityAt: 5,
  });

  return sessionHolderNames(database);
}

it("names a Checkout's holder by its Project, its latest open Session and the Checkout's folder", async () => {
  expect(await names().of(checkout)).toEqual({
    project: 'project',
    session: 'Fix onboarding dots',
    checkout: 'worktree',
  });
});

it('leaves the Session out when no open Session has a title, or none is left', async () => {
  const holders = names();

  expect(
    await holders.of({
      projectId: 'project-1',
      checkoutPath: '/project/blank',
    }),
  ).toMatchObject({ session: null, checkout: 'blank' });
  expect(
    await holders.of({ projectId: 'project-1', checkoutPath: '/gone' }),
  ).toMatchObject({ session: null, checkout: 'gone' });
});

it('owns a Checkout while a Session on it is open, and not once every one is archived or none was there', () => {
  const { database, remove } = openTestDatabase({ id: 'owners' });
  onTestFinished(remove);

  insertSession(database, { id: 'open', checkoutPath: worktree });
  insertSession(database, {
    id: 'done',
    checkoutPath: '/project/done',
    archivedAt: 1,
  });

  const owners = sessionLeaseOwners(database);

  expect(owners.hasSession(checkout)).toBe(true);
  expect(
    owners.hasSession({ projectId: 'project-1', checkoutPath: '/project/done' }),
  ).toBe(false);
  expect(
    owners.hasSession({ projectId: 'project-1', checkoutPath: '/gone' }),
  ).toBe(false);
});
