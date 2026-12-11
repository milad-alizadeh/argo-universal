import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { promptedArchiveSession } from '#mocks/archive';
import { closeTestSession } from '#mocks/close-session';

type LaunchFailedFixture = {
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  sessionId: string;
};

async function launchFailedSession(): Promise<LaunchFailedFixture> {
  const host = await startAcpEngine({
    steps: [],
    responses: {
      'session/resume': [
        { error: { code: -32000, message: 'Resume failed on restart' } },
      ],
    },
  });

  const { sessionId } = await promptedArchiveSession(host);
  await closeTestSession(host, { sessionId });

  await expect(host.caller.session.open({ sessionId })).rejects.toThrow(
    'Resume failed on restart',
  );

  return { host, sessionId };
}

it('renames a Session whose launch failed', async () => {
  const { host, sessionId } = await launchFailedSession();

  await expect(
    host.caller.session.rename({
      sessionId,
      title: 'Renamed after failed launch',
    }),
  ).resolves.toEqual({});

  expect(
    (await host.caller.session.list({ archived: false })).sessions,
  ).toMatchObject([{ sessionId, title: 'Renamed after failed launch' }]);
});

it('cancels a Session whose launch failed', async () => {
  const { host, sessionId } = await launchFailedSession();

  await expect(host.caller.session.cancel({ sessionId })).resolves.toEqual({});
});

it('archives a Session whose launch failed', async () => {
  const { host, sessionId } = await launchFailedSession();

  await expect(
    host.caller.session.archive({ sessionId, inspectCheckout: true }),
  ).resolves.toEqual({});
  await expect(host.caller.session.archive({ sessionId })).resolves.toEqual({});

  expect(
    (await host.caller.session.list({ archived: true })).sessions,
  ).toMatchObject([{ sessionId }]);
});
