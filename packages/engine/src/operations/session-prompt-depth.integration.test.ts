import { expect, it } from 'vitest';
import { runOperation } from '#mocks/operations';
import { delegationJourney, startDelegated } from '#mocks/session-delegation';

it('prompts a Session two levels down without approval', async () => {
  const journey = await delegationJourney();
  const child = await startDelegated(journey);
  const grandchild = await startDelegated(journey, child);

  await expect(
    runOperation(child.caller.operations, {
      id: 'session.prompt',
      params: {
        sessionId: grandchild.sessionId,
        prompt: [{ type: 'text', text: 'Continue two levels down' }],
      },
    }),
  ).resolves.toMatchObject({ turn: { sessionId: grandchild.sessionId } });
});
