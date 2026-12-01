import { expect, it } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import { operationCaller, runOperation } from '#mocks/operations';

it('refuses an unknown Operation id as a bad request that names it and the closest ones', async () => {
  const caller = await operationCaller(await startEngineTestHost());

  await expect(
    runOperation(caller.operations, { id: 'session.promt', params: {} }),
  ).rejects.toMatchObject({
    data: { code: 'BAD_REQUEST' },
    message: expect.stringMatching(
      /Unknown Operation session\.promt\. Closest:\n- session\.prompt\(sessionId, prompt, /u,
    ),
  });
});

it('refuses invalid params with the Operation signature and input schema, so the next call can be right', async () => {
  const caller = await operationCaller(await startEngineTestHost());

  const refusal = runOperation(caller.operations, {
    id: 'session.setTodoStep',
    params: { step: 1, status: 'done' },
  });

  await expect(refusal).rejects.toMatchObject({
    data: { code: 'BAD_REQUEST' },
    message: expect.stringContaining(
      'Expected: session.setTodoStep(step, status: pending|in_progress|completed, sessionId?)',
    ),
  });
  await expect(refusal).rejects.toMatchObject({
    message: expect.stringMatching(/Input schema: \{"type":"object"/u),
  });
});
