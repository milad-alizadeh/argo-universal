import { SessionListCompactOutput, SessionListOutput } from '@repo/contracts';
import { project } from '@repo/db/schema';
import { expect, it, onTestFinished } from 'vitest';
import {
  insertEndedTurn,
  insertSession,
  openTestDatabase,
} from '#mocks/database';
import { startEngineTestHost } from '#mocks/engine';
import { operationCaller, runOperation } from '#mocks/operations';
import { scriptedEngineInput } from '#mocks/scripted-engine';

const sessionListOperation = 'session.list';

const recentId = 'older-created-but-active';

const lessActiveId = 'newer-created-less-active';

const archivedId = 'archived-session';

const recentBranch = 'feat/recent';

it('returns compact non-archived Sessions across all Projects ordered by recent activity, with PRs and paging', async () => {
  const { database, remove } = openTestDatabase({
    id: recentId,
    title: 'Recently active',
    createdAt: 10,
    activityAt: 300,
    checkoutBranch: recentBranch,
  });

  insertEndedTurn(database, recentId);
  onTestFinished(remove);

  database
    .insert(project)
    .values({
      id: 'project-2',
      path: '/other-project',
      name: 'Other Project',
      createdAt: 2,
    })
    .run();

  insertSession(database, {
    id: lessActiveId,
    projectId: 'project-2',
    title: 'Less active',
    createdAt: 200,
    activityAt: 100,
    checkoutBranch: 'feat/other',
  });
  insertEndedTurn(database, lessActiveId);

  insertSession(database, {
    id: archivedId,
    projectId: 'project-2',
    title: 'Archived work',
    createdAt: 500,
    activityAt: 500,
    archivedAt: 500,
  });
  insertEndedTurn(database, archivedId);

  const host = await startEngineTestHost({
    database,
    ...scriptedEngineInput(),
  });

  const cli = await operationCaller(host);

  const firstPage = SessionListCompactOutput.parse(
    await runOperation(cli.operations, {
      id: sessionListOperation,
      params: { limit: 1 },
    }),
  );

  expect(firstPage.sessions).toEqual([
    expect.objectContaining({
      sessionId: recentId,
      projectId: 'project-1',
      projectName: 'project',
      title: 'Recently active',
      activityAt: 300,
      branch: recentBranch,
      pullRequest: null,
      archivedAt: null,
    }),
  ]);
  expect(firstPage.nextCursor).not.toBeNull();
  const cursor = firstPage.nextCursor;

  if (!cursor) throw new Error('Expected a nextCursor');

  const secondPage = SessionListCompactOutput.parse(
    await runOperation(cli.operations, {
      id: sessionListOperation,
      params: { limit: 1, cursor },
    }),
  );

  expect(secondPage.sessions).toEqual([
    expect.objectContaining({
      sessionId: lessActiveId,
      projectId: 'project-2',
      projectName: 'Other Project',
      title: 'Less active',
      activityAt: 100,
      branch: 'feat/other',
      pullRequest: null,
      archivedAt: null,
    }),
  ]);
  expect(secondPage.nextCursor).toBeNull();

  const all = SessionListCompactOutput.parse(
    await runOperation(cli.operations, {
      id: sessionListOperation,
      params: { archived: 'all' },
    }),
  );

  expect(all.sessions.map((row) => row.sessionId)).toEqual([
    archivedId,
    recentId,
    lessActiveId,
  ]);

  const full = SessionListOutput.parse(
    await runOperation(cli.operations, {
      id: sessionListOperation,
      params: { view: 'full' },
    }),
  );

  expect(full.sessions.map((row) => row.sessionId)).toEqual([
    recentId,
    lessActiveId,
  ]);
  expect(full.sessions[0]?.checkout.branch).toBe(recentBranch);

  // The App's own procedure still orders by creation time and returns full SessionInfo.
  const app = await host.caller.session.list({});

  expect(app.sessions.map((row) => row.sessionId)).toEqual([
    lessActiveId,
    recentId,
  ]);
});
