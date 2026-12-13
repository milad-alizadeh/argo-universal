import { existsSync } from 'node:fs';
import { expect, it, onTestFinished } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { archiveProjectPath, promptedArchiveSession } from '#mocks/archive';

const { projectId } = emptySessionInput;

const main = { type: 'main' as const };

const prompt = [{ type: 'text' as const, text: 'Keep working' }];

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

const listedIds = async (host: Host): Promise<string[]> =>
  (await host.caller.project.list()).map(({ id }) => id);

const archivedIds = async (host: Host): Promise<string[]> =>
  (await host.caller.session.list({ archived: true })).sessions.map(
    (listed) => listed.sessionId,
  );

// A Project removed after one prompted Session in its main Checkout.
async function removedProject(): Promise<{
  host: Host;
  sessionId: string;
  path: string;
}> {
  const host = await startAcpEngine({ steps: [] });
  const { sessionId } = await promptedArchiveSession(host, main);
  const path = archiveProjectPath(host);

  await host.caller.project.remove({ projectId });

  return { host, sessionId, path };
}

it('stops listing a removed Project', async () => {
  const { host } = await removedProject();

  expect(await listedIds(host)).not.toContain(projectId);
});

it('archives a removed Project’s Sessions', async () => {
  const { host, sessionId } = await removedProject();

  expect(await archivedIds(host)).toContain(sessionId);
});

it('keeps a removed Project’s folder', async () => {
  const { path } = await removedProject();

  expect(existsSync(path)).toBe(true);
});

it('lists a removed Project again, with its archived Sessions, when its folder is added again', async () => {
  const { host, sessionId, path } = await removedProject();

  expect(await host.caller.project.add({ path })).toEqual({ projectId });
  expect(
    (await host.caller.session.list({ archived: true, projectId })).sessions,
  ).toEqual([expect.objectContaining({ sessionId })]);
});

it('refuses a new Session in a removed Project', async () => {
  const { host } = await removedProject();

  await expect(
    host.caller.session.new({ ...emptySessionInput, checkout: main }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('refuses to remove a removed Project again', async () => {
  const { host } = await removedProject();

  await expect(host.caller.project.remove({ projectId })).rejects.toMatchObject(
    { code: 'NOT_FOUND' },
  );
});

it('refuses a Project the Server does not have', async () => {
  const host = await startAcpEngine({ steps: [] });

  await expect(
    host.caller.project.remove({ projectId: 'missing' }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

// A Project with a Session that is idle and one whose Turn holds until the test ends.
async function workingProject(): Promise<{ host: Host; idleId: string }> {
  const turn = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();

  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        { steps: [{ type: 'gate', waitFor: turn.promise, entered }] },
      ],
    },
  });

  onTestFinished(() => turn.resolve());

  const idle = await host.caller.session.new({
    ...emptySessionInput,
    checkout: main,
  });

  const working = await host.caller.session.new({
    ...emptySessionInput,
    checkout: main,
  });

  await host.caller.session.prompt({ ...working, prompt });
  await entered.promise;

  return { host, idleId: idle.sessionId };
}

it('refuses while a Session works, before archiving any', async () => {
  const { host, idleId } = await workingProject();

  await expect(host.caller.project.remove({ projectId })).rejects.toMatchObject(
    { code: 'CONFLICT' },
  );
  expect(await archivedIds(host)).not.toContain(idleId);
  expect(await listedIds(host)).toContain(projectId);
});
