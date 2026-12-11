import { expect, it } from 'vitest';
import {
  delegationJourney,
  holdSession,
  startDelegated,
} from '#mocks/session-delegation';

// Argo puts no running-Session or depth limit on delegation (ADR-0044): an Agent starts as many as the person could.

it('starts an eleventh running Session while ten it started still run', async () => {
  const journey = await delegationJourney();

  for (let index = 0; index < 10; index += 1) {
    const child = await startDelegated(journey);
    await holdSession(journey, child.sessionId);
  }

  const eleventh = await startDelegated(journey);

  expect(
    await journey.host.caller.session.get({ sessionId: eleventh.sessionId }),
  ).toMatchObject({ startedBySessionId: journey.caller.sessionId });
}, 30_000);

it('starts a Session three levels down the delegation tree', async () => {
  const journey = await delegationJourney();
  const child = await startDelegated(journey);
  const grandchild = await startDelegated(journey, child);
  await holdSession(journey, grandchild.sessionId);

  const great = await startDelegated(journey, grandchild);

  expect(
    await journey.host.caller.session.get({ sessionId: great.sessionId }),
  ).toMatchObject({ startedBySessionId: grandchild.sessionId });
}, 30_000);
