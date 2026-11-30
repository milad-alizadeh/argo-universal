import {
  SessionNewOutput,
  type ProjectCheckoutChoice,
  type SessionNewInput,
} from '@repo/contracts';
import { OperationExecution } from '@repo/contracts/operations';
import { expect, it } from 'vitest';
import { emptySessionInput } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { runOperation } from '#mocks/operations';
import {
  delegationJourney,
  type DelegationJourney,
} from '#mocks/session-delegation';

const { projectId } = emptySessionInput;

const worktree = { type: 'worktree' as const, baseBranch: 'main' };

const prompt = [{ type: 'text' as const, text: 'Delegated work' }];

// A Session runs session.new naming only its Prompt, and the Checkout when given.
async function startFromSession(
  journey: DelegationJourney,
  checkout?: SessionNewInput['checkout'],
): Promise<SessionNewOutput> {
  const created = SessionNewOutput.parse(
    OperationExecution.parse(
      await runOperation(journey.caller.caller.operations, {
        wait: true,
        id: 'session.new',
        params: checkout ? { prompt, checkout } : { prompt },
      }),
    ).result,
  );

  await waitForAcpSessionIdle(journey.host, created.sessionId);

  return created;
}

const projectChoice = async (
  journey: DelegationJourney,
): Promise<ProjectCheckoutChoice | undefined> =>
  (await journey.host.caller.project.list()).find(({ id }) => id === projectId)
    ?.checkoutChoice;

it("starts a Session in a new worktree when the Project's choice is a worktree and session.new names no Checkout", async () => {
  const journey = await delegationJourney();
  await journey.host.caller.project.update({
    projectId,
    checkoutChoice: worktree,
  });

  const started = await startFromSession(journey);

  expect(await journey.host.caller.session.get(started)).toMatchObject({
    checkout: { type: 'worktree' },
  });
}, 20_000);

it("keeps the Project's choice when a Session starts another in the main Checkout", async () => {
  const journey = await delegationJourney();
  await journey.host.caller.project.update({
    projectId,
    checkoutChoice: worktree,
  });

  const started = await startFromSession(journey, { type: 'main' });

  expect(await journey.host.caller.session.get(started)).toMatchObject({
    checkout: { type: 'main' },
  });
  expect(await projectChoice(journey)).toEqual(worktree);
});

it("remembers the main Checkout the person chooses as the Project's choice", async () => {
  const journey = await delegationJourney();
  await journey.host.caller.project.update({
    projectId,
    checkoutChoice: worktree,
  });

  await journey.host.caller.session.new(emptySessionInput);

  expect(await projectChoice(journey)).toEqual({ type: 'main' });
});
