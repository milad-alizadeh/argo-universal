import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SessionChangesOutput, SessionDiffOutput } from '@repo/contracts';
import { expect, it } from 'vitest';
import { emptySessionInput } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { closeTestSession } from '#mocks/close-session';
import { operationCaller, runOperation } from '#mocks/operations';
import { startSessionJourney } from '#mocks/session-journey';

async function changedFilesHost(): Promise<
  Awaited<ReturnType<typeof startSessionJourney>> & {
    sessionId: string;
    checkout: string;
  }
> {
  const host = await startSessionJourney();
  const created = await host.caller.session.new(emptySessionInput);

  const project = (await host.caller.project.list()).find(
    ({ id }) => id === 'project-1',
  );

  if (!project) throw new Error('Missing fixture Project');
  await writeFile(join(project.path, 'first.txt'), 'first\n');
  await writeFile(join(project.path, 'second.txt'), 'second\n');

  return { ...host, ...created, checkout: project.path };
}

const getSession = 'session.get';

it('lists Sessions through the user-token Operation (compact by default, full with view) and the generated App query', async () => {
  const host = await startSessionJourney();
  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: [{ type: 'text', text: 'Continue' }],
  });
  const caller = await operationCaller(host);

  const compact = await runOperation(caller.operations, {
    id: 'session.list',
    params: { projectId: 'project-1' },
  });

  expect(compact).toMatchObject({
    sessions: [
      {
        sessionId: 'session-1',
        projectId: 'project-1',
        projectName: expect.any(String),
        agent: 'mock',
        title: 'Continue',
        branch: null,
        pullRequest: null,
        archivedAt: null,
      },
    ],
    nextCursor: null,
  });
  expect(compact).not.toMatchObject({
    sessions: [expect.objectContaining({ checkout: expect.anything() })],
  });

  const full = await runOperation(caller.operations, {
    id: 'session.list',
    params: { projectId: 'project-1', view: 'full' },
  });

  expect(full).toEqual(
    await host.caller.session.list({ projectId: 'project-1' }),
  );
  await expect(
    host.caller.session.list({ view: 'compact' }),
  ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});

it('reads a stored Session snapshot without opening its Agent', async () => {
  const host = await startSessionJourney();
  const caller = await operationCaller(host);

  const result = await runOperation(caller.operations, {
    id: getSession,
    params: { sessionId: 'session-1' },
  });

  expect(result).toMatchObject({
    projectId: 'project-1',
    state: 'idle',
    activeTurnId: null,
    configOptions: [],
    checkout: { type: 'main' },
  });
  expect(result).toEqual(
    await runOperation(caller.operations, {
      id: getSession,
      params: { sessionId: 'session-1' },
    }),
  );
  expect(host.agent.processes).toHaveLength(0);
});

it('pages changed files through the user-token Operation while retaining comparison totals', async () => {
  const host = await changedFilesHost();
  const launches = host.agent.processes.length;
  const caller = await operationCaller(host);

  const first = SessionChangesOutput.parse(
    await runOperation(caller.operations, {
      id: 'session.changes',
      params: { sessionId: host.sessionId, limit: 1 },
    }),
  );

  expect(first).toMatchObject({
    summary: { files: 2, additions: 2, deletions: 0 },
    files: [{ path: 'first.txt' }],
    nextCursor: 1,
  });
  expect(
    await runOperation(caller.operations, {
      id: 'session.changes',
      params: {
        sessionId: host.sessionId,
        limit: 1,
        cursor: first.nextCursor,
        direction: 'forward',
      },
    }),
  ).toMatchObject({ files: [{ path: 'second.txt' }], nextCursor: null });
  expect(host.agent.processes).toHaveLength(launches);
});

it('pages a changed file diff by lines through the user-token Operation', async () => {
  const host = await changedFilesHost();
  await writeFile(join(host.checkout, 'first.txt'), 'one\ntwo\nthree\n');
  const caller = await operationCaller(host);

  const first = SessionDiffOutput.parse(
    await runOperation(caller.operations, {
      id: 'session.diff',
      params: { sessionId: host.sessionId, path: 'first.txt', limit: 2 },
    }),
  );

  expect(first).toMatchObject({
    nextCursor: 2,
    patch: { text: expect.not.stringContaining('+three') },
  });
  expect(
    await runOperation(caller.operations, {
      id: 'session.diff',
      params: {
        sessionId: host.sessionId,
        path: 'first.txt',
        cursor: first.nextCursor,
        limit: 2,
      },
    }),
  ).toMatchObject({
    nextCursor: null,
    patch: { text: expect.stringContaining('@@ -0,0 +3,1 @@') },
  });
});

it('reads a closed Session snapshot with its current Checkout totals without reopening its Agent', async () => {
  const host = await changedFilesHost();
  await host.caller.session.prompt({
    sessionId: host.sessionId,
    prompt: [{ type: 'text', text: 'Review these changes' }],
  });
  await host.caller.session.cancel({ sessionId: host.sessionId });
  await waitForAcpSessionIdle(host, host.sessionId);
  await closeTestSession(host, { sessionId: host.sessionId });
  const launches = host.agent.processes.length;
  const caller = await operationCaller(host);

  expect(
    await runOperation(caller.operations, {
      id: getSession,
      params: { sessionId: host.sessionId },
    }),
  ).toMatchObject({
    state: 'idle',
    changes: { files: 2, additions: 2, deletions: 0 },
  });
  expect(host.agent.processes).toHaveLength(launches);
});
