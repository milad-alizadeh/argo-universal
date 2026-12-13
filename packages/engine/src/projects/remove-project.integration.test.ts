import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { archiveProjectPath, promptedArchiveSession } from '#mocks/archive';

const { projectId } = emptySessionInput;

const listedIds = async (
  host: Awaited<ReturnType<typeof startAcpEngine>>,
): Promise<string[]> => (await host.caller.project.list()).map(({ id }) => id);

it('archives a removed Project’s Sessions, stops listing it, and keeps its folder', async () => {
  const host = await startAcpEngine({ steps: [] });
  const { sessionId } = await promptedArchiveSession(host, { type: 'main' });
  const path = archiveProjectPath(host);

  await host.caller.project.remove({ projectId });

  expect(await listedIds(host)).not.toContain(projectId);
  expect(
    (await host.caller.session.list({ archived: true })).sessions.map(
      (listed) => listed.sessionId,
    ),
  ).toContain(sessionId);
  expect(existsSync(path)).toBe(true);
});

it('lists a removed Project again, with its archived Sessions, when its folder is added again', async () => {
  const host = await startAcpEngine({ steps: [] });
  const { sessionId } = await promptedArchiveSession(host, { type: 'main' });
  const path = archiveProjectPath(host);
  await host.caller.project.remove({ projectId });

  expect(await host.caller.project.add({ path })).toEqual({ projectId });
  expect(await listedIds(host)).toContain(projectId);
  expect(
    (await host.caller.session.list({ archived: true, projectId })).sessions,
  ).toEqual([expect.objectContaining({ sessionId })]);
});

it('refuses a Project the Server does not have', async () => {
  const host = await startAcpEngine({ steps: [] });

  await expect(
    host.caller.project.remove({ projectId: 'missing' }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});
