import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { operationCaller } from '#mocks/operations';
import { connectPairedRelay } from '#mocks/paired-relay';

it('refuses to run a Session Operation locally when its paired Server is unavailable', async () => {
  const home = await startAcpEngine();
  const cli = await operationCaller(home);

  await expect(
    cli.operations.run.mutate({
      id: 'session.list',
      params: { projectId: 'project-1', server: 'unavailable-server' },
    }),
  ).rejects.toThrow('Paired Server is unavailable');
});

type Engine = Awaited<ReturnType<typeof startAcpEngine>>;

async function pairedSession(): Promise<{
  local: Engine;
  remote: Engine;
  serverId: string;
  sessionId: string;
  run: (id: string, params: Record<string, Json>) => Promise<void>;
}> {
  const local = await startAcpEngine();
  const remote = await startAcpEngine();

  const { sessionId } = await remote.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'Finish on the paired Server' }],
  });

  await waitForAcpSessionIdle(remote, sessionId);

  const { serverId } = await connectPairedRelay(local.url, remote);
  const cli = await operationCaller(local);

  const run = async (
    id: string,
    params: Record<string, Json>,
  ): Promise<void> => {
    await cli.operations.run.mutate({ id, params });
  };

  return { local, remote, serverId, sessionId, run };
}

const archivedAt = async (
  remote: Engine,
  sessionId: string,
): Promise<number | null | undefined> =>
  (await remote.caller.session.list({})).sessions.find(
    (session) => session.sessionId === sessionId,
  )?.archivedAt;

it("renames, archives and restores a paired Server's Session", async () => {
  const { local, remote, serverId, sessionId, run } = await pairedSession();

  await run('session.rename', {
    sessionId,
    title: 'Renamed from another Server',
    server: serverId,
  });
  expect(await remote.caller.session.get({ sessionId })).toMatchObject({
    title: 'Renamed from another Server',
  });

  await run('session.archive', { sessionId, server: serverId });
  await expect.poll(() => archivedAt(remote, sessionId)).toBeTypeOf('number');

  await run('session.unarchive', { sessionId, server: serverId });
  await expect.poll(() => archivedAt(remote, sessionId)).toBeNull();

  expect(
    (await local.caller.session.list({})).sessions.map(
      (session) => session.sessionId,
    ),
  ).not.toContain(sessionId);
}, 30_000);

it('asks for the Session to rename on a paired Server, since the caller is not one there', async () => {
  const { serverId, run } = await pairedSession();

  await expect(
    run('session.rename', { title: 'Which one?', server: serverId }),
  ).rejects.toThrow('Pass the Session to rename on a paired Server');
}, 30_000);

it("refuses a paired Server's Checkout confirmation, which needs the App on that Server", async () => {
  const { remote, serverId, sessionId, run } = await pairedSession();

  await expect(
    run('session.archive', {
      sessionId,
      inspectCheckout: true,
      server: serverId,
    }),
  ).rejects.toThrow(
    'Checkout confirmation requires an authenticated App action',
  );
  expect(await archivedAt(remote, sessionId)).toBeNull();
}, 30_000);
