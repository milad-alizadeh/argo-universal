import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { promptedArchiveSession } from '#mocks/archive';
import { closeTestSession } from '#mocks/close-session';

it('treats a launch-failed Session as idle for archive, rename and cancel while closing', async () => {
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

  // Open fails on resume and settles to closed; while failed, archive, rename and cancel all succeed.
  await expect(host.caller.session.open({ sessionId })).rejects.toThrow(
    'Resume failed on restart',
  );

  await expect(
    host.caller.session.rename({
      sessionId,
      title: 'Renamed after failed launch',
    }),
  ).resolves.toEqual({});

  await expect(
    host.caller.session.cancel({ sessionId }),
  ).resolves.toEqual({});

  await expect(
    host.caller.session.archive({
      sessionId,
      inspectCheckout: true,
    }),
  ).resolves.toEqual({});

  await expect(
    host.caller.session.archive({ sessionId }),
  ).resolves.toEqual({});

  expect(
    (await host.caller.session.list({ archived: true })).sessions,
  ).toMatchObject([
    {
      sessionId,
      title: 'Renamed after failed launch',
    },
  ]);
});
