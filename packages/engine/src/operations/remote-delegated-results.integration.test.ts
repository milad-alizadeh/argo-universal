import type { RemoteOutcome } from '@repo/contracts/operations/paired-servers';
import { currentPluginSurface } from '@repo/contracts/plugins/kit';
import { expect, it, onTestFinished } from 'vitest';
import { connectNavigationApp } from '#mocks/navigation-app';
import { delegationJourney } from '#mocks/session-delegation';
import { recordForwardedFollowThrough } from '../sessions/orchestration/remote-follow-through';
import { writeJobs } from '../storage';

const starterText = 'Delegate to a paired Server';

async function runningStarter(): Promise<{
  journey: Awaited<ReturnType<typeof delegationJourney>>;
  app: ReturnType<typeof connectNavigationApp>;
  starterTurnId: string;
}> {
  const gate = Promise.withResolvers<void>();

  onTestFinished(() => gate.resolve());

  const journey = await delegationJourney({
    replies: [
      { prompt: starterText, steps: [{ type: 'gate', waitFor: gate.promise }] },
    ],
  });

  const { host, caller } = journey;

  await host.caller.session.prompt({
    sessionId: caller.sessionId,
    prompt: [{ type: 'text', text: starterText }],
  });

  await expect
    .poll(
      async () =>
        (await host.caller.session.get({ sessionId: caller.sessionId }))
          .activeTurnId,
    )
    .toEqual(expect.any(String));

  const { activeTurnId } = await host.caller.session.get({
    sessionId: caller.sessionId,
  });

  const starterTurnId = activeTurnId ?? '';

  // The Prompt to the paired Server 'mini' went out with Follow-through.
  writeJobs(host.database, [
    recordForwardedFollowThrough('mini', starterTurnId),
  ]);

  const app = connectNavigationApp(host.url, currentPluginSurface('desktop'));

  onTestFinished(() => app.close());
  await app.ready;

  return { journey, app, starterTurnId };
}

const outcome = (
  starterSessionId: string,
  starterTurnId: string,
  id = 'record-1',
): RemoteOutcome => ({
  id,
  starterSessionId,
  starterTurnId,
  title: 'Remote review',
  outcome: {
    sourceSessionId: 'remote-session',
    turnId: 'remote-turn',
    stopReason: 'end_turn',
    error: null,
    excerpt: 'Remote review complete.',
  },
});

it('queues an outcome handed over twice only once', async () => {
  const { journey, app, starterTurnId } = await runningStarter();
  const starterId = journey.caller.sessionId;

  const offered = {
    serverId: 'mini',
    outcomes: [outcome(starterId, starterTurnId)],
  };

  await app.client.operations.acceptRemoteOutcomes.mutate(offered);
  await app.client.operations.acceptRemoteOutcomes.mutate(offered);

  await expect
    .poll(
      async () =>
        (await journey.host.caller.session.get({ sessionId: starterId }))
          .promptQueue.items,
    )
    .toEqual([
      expect.objectContaining({
        sender: expect.objectContaining({
          sessionId: 'remote-session',
          delegatedResult: [JSON.stringify(['mini', 'record-1'])],
          resultPreview: {
            title: 'Remote review',
            excerpt: 'Remote review complete.',
          },
        }),
      }),
    ]);
}, 30_000);

it('drops an outcome whose starter closed Follow-through, and still accepts the handover', async () => {
  const { journey, app, starterTurnId } = await runningStarter();
  const starterId = journey.caller.sessionId;

  await journey.host.caller.session.closeFollowThrough({
    sessionId: starterId,
  });
  await expect(
    app.client.operations.acceptRemoteOutcomes.mutate({
      serverId: 'mini',
      outcomes: [outcome(starterId, starterTurnId)],
    }),
  ).resolves.toBeUndefined();

  // Longer than the delegated results' coalescing, so a stored outcome would have reached the queue.
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(
    (await journey.host.caller.session.get({ sessionId: starterId }))
      .promptQueue.items,
  ).toEqual([]);
}, 30_000);

it('drops an outcome from a Server the starter Turn never delegated to', async () => {
  const { journey, app, starterTurnId } = await runningStarter();
  const starterId = journey.caller.sessionId;

  await app.client.operations.acceptRemoteOutcomes.mutate({
    serverId: 'another-server',
    outcomes: [outcome(starterId, starterTurnId)],
  });

  // Longer than the delegated results' coalescing, so a stored outcome would have reached the queue.
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(
    (await journey.host.caller.session.get({ sessionId: starterId }))
      .promptQueue.items,
  ).toEqual([]);
}, 30_000);

it('refuses a handover from a Connection that is not this Server’s own App', async () => {
  const { journey, starterTurnId } = await runningStarter();

  await expect(
    journey.caller.caller.operations.acceptRemoteOutcomes.mutate({
      serverId: 'mini',
      outcomes: [outcome(journey.caller.sessionId, starterTurnId)],
    }),
  ).rejects.toThrow('This action requires an authenticated App');
}, 30_000);
