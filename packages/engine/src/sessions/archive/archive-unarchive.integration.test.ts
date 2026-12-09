import { existsSync } from 'node:fs';
import { project, session } from '@repo/db/schema';
import { sessionBranch } from '@repo/git';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { archiveProjectPath, promptedArchiveSession } from '#mocks/archive';
import { closeTestSession } from '#mocks/close-session';
import { insertSession } from '#mocks/database';
import { startEngineTestHost } from '#mocks/engine';
import { delegationJourney, startDelegated } from '#mocks/session-delegation';
import { sessionJourneyGit } from '#mocks/session-journey';
import { lastNoticeTitle } from '#mocks/session-restart';

const prompt = [{ type: 'text' as const, text: 'Keep this Session' }];

const archiveUndoMs = 200;

const worktree = { type: 'worktree' as const, baseBranch: 'main' };

const starter = { type: 'starter' as const };

it('recreates a removed Checkout so the Session can be prompted again', async () => {
  const host = await startAcpEngine({ steps: [], archiveUndoMs });
  const created = await promptedArchiveSession(host);
  const branch = sessionBranch(created.sessionId);

  await host.caller.session.archive({ sessionId: created.sessionId });
  await closeTestSession(host, { sessionId: created.sessionId });
  expect(existsSync(created.path)).toBe(false);

  await host.caller.session.unarchive({ sessionId: created.sessionId });

  expect(existsSync(created.path)).toBe(true);
  expect(
    await host.caller.session.get({ sessionId: created.sessionId }),
  ).toMatchObject({ archivedAt: null });
  expect(await lastNoticeTitle(host, created.sessionId)).toBe(
    `Unarchived. Checkout recreated on ${branch}.`,
  );
  await host.caller.session.prompt({
    sessionId: created.sessionId,
    prompt,
  });
  await waitForAcpSessionIdle(host, created.sessionId);
}, 20000);

it('keeps a Checkout that is still on disk', async () => {
  const host = await startAcpEngine({ steps: [], archiveUndoMs });
  const projectId = host.database.select().from(project).get()?.id ?? '';

  await host.caller.project.update({
    projectId,
    deleteWorktreeOnArchive: false,
  });

  const created = await promptedArchiveSession(host);

  await host.caller.session.archive({ sessionId: created.sessionId });
  await closeTestSession(host, { sessionId: created.sessionId });
  expect(existsSync(created.path)).toBe(true);

  await host.caller.session.unarchive({ sessionId: created.sessionId });

  expect(existsSync(created.path)).toBe(true);
  expect(await lastNoticeTitle(host, created.sessionId)).toBe('Unarchived.');
}, 15000);

it('leaves the Session archived when its branch is gone', async () => {
  const host = await startAcpEngine({ steps: [], archiveUndoMs });
  const created = await promptedArchiveSession(host);
  const branch = sessionBranch(created.sessionId);

  await host.caller.session.archive({ sessionId: created.sessionId });
  await closeTestSession(host, { sessionId: created.sessionId });
  expect(existsSync(created.path)).toBe(false);
  sessionJourneyGit(archiveProjectPath(host))('branch', '-D', branch);

  await expect(
    host.caller.session.unarchive({ sessionId: created.sessionId }),
  ).rejects.toMatchObject({
    code: 'CONFLICT',
    message: expect.stringContaining('gone'),
  });
  expect(existsSync(created.path)).toBe(false);
  expect(
    await host.caller.session.get({ sessionId: created.sessionId }),
  ).toMatchObject({ archivedAt: expect.any(Number) });
}, 15000);

async function archivedChild(): Promise<{
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  sessionId: string;
}> {
  const host = await startAcpEngine({ steps: [], archiveUndoMs });
  const created = await promptedArchiveSession(host);

  insertSession(host.database, {
    id: 'child',
    parentSessionId: created.sessionId,
    checkoutPath: created.path,
  });
  await host.caller.session.archive({ sessionId: created.sessionId });
  await closeTestSession(host, { sessionId: created.sessionId });

  return { host, sessionId: created.sessionId };
}

function childArchivedAt(
  host: Awaited<ReturnType<typeof startAcpEngine>>,
): number | null | undefined {
  return host.database
    .select()
    .from(session)
    .where(eq(session.id, 'child'))
    .get()?.archivedAt;
}

it('refuses to unarchive a child Session on its own', async () => {
  const { host } = await archivedChild();

  await expect(
    host.caller.session.unarchive({ sessionId: 'child' }),
  ).rejects.toMatchObject({ code: 'CONFLICT' });
  expect(childArchivedAt(host)).toEqual(expect.any(Number));
}, 15000);

it('restores a child with its parent after the Undo window', async () => {
  const { host, sessionId } = await archivedChild();

  await host.caller.session.unarchive({ sessionId });
  expect(childArchivedAt(host)).toBeNull();
}, 15000);

async function archivedBorrower(): Promise<{
  journey: Awaited<ReturnType<typeof delegationJourney>>;
  started: Awaited<ReturnType<typeof startDelegated>>;
  owner: { sessionId: string };
}> {
  const journey = await delegationJourney({
    checkout: worktree,
    agent: { archiveUndoMs },
  });

  const started = await startDelegated(journey, journey.caller, starter);
  const owner = { sessionId: journey.caller.sessionId };

  await journey.host.caller.session.archive(owner);
  await closeTestSession(journey.host, owner);

  return { journey, started, owner };
}

it('refuses to unarchive a borrowed Checkout on its own', async () => {
  const { journey, started } = await archivedBorrower();

  await expect(
    journey.host.caller.session.unarchive({ sessionId: started.sessionId }),
  ).rejects.toMatchObject({ code: 'CONFLICT' });
  expect(
    await journey.host.caller.session.get({ sessionId: started.sessionId }),
  ).toMatchObject({ archivedAt: expect.any(Number) });
}, 20000);

it('restores a borrower with the Session that owns the Checkout after the Undo window', async () => {
  const { journey, started, owner } = await archivedBorrower();

  await journey.host.caller.session.unarchive(owner);
  expect(
    await journey.host.caller.session.get({ sessionId: started.sessionId }),
  ).toMatchObject({ archivedAt: null });
}, 20000);

it('offers every Schedule it left paused after the Undo window', async () => {
  const host = await startAcpEngine({ steps: [], archiveUndoMs });
  const { project: projects, session: sessions } = host.caller;

  const saved = await projects.scheduleCreate({
    projectId: 'project-1',
    agent: 'mock',
    instructions: 'Review the build',
    cadence: { type: 'interval', intervalSeconds: 3600 },
    checkout: { type: 'main' },
  });

  const target = { sessionId: saved.sessionId };

  const manual = await sessions.schedulePrompt({
    ...target,
    intervalSeconds: 3600,
    prompt: [{ type: 'text' as const, text: 'Check the deploy' }],
  });

  await sessions.manageSchedule({
    ...target,
    id: manual.id,
    action: 'pause',
  });
  await waitForAcpSessionIdle(host, saved.sessionId);
  await sessions.archive(target);
  await closeTestSession(host, target);

  const { resumableSchedules } = await sessions.unarchive(target);

  expect(resumableSchedules).toEqual(
    expect.arrayContaining([
      { ...target, id: saved.id },
      { ...target, id: manual.id },
    ]),
  );
  expect(
    (await sessions.listSchedules(target))
      .filter((item) => item.paused)
      .map(({ id }) => id)
      .sort(),
  ).toEqual([saved.id, manual.id].sort());
}, 20000);

it('recreates a Checkout that a restarted Engine removed', async () => {
  const host = await startAcpEngine({ steps: [] });
  const created = await promptedArchiveSession(host);

  await closeTestSession(host, { sessionId: created.sessionId });
  await host.caller.session.archive({ sessionId: created.sessionId });
  await host.stop();
  expect(existsSync(created.path)).toBe(true);

  const restarted = await startEngineTestHost({ home: host.home });

  await expect.poll(() => existsSync(created.path)).toBe(false);
  await restarted.caller.session.unarchive({ sessionId: created.sessionId });
  expect(existsSync(created.path)).toBe(true);
  expect(
    await restarted.caller.session.get({ sessionId: created.sessionId }),
  ).toMatchObject({ archivedAt: null });
  await restarted.stop();
}, 20000);
