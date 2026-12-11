import type { PromptRequest } from '@agentclientprotocol/sdk/unstable';
import { SessionNewOutput } from '@repo/contracts';
import { OperationExecution } from '@repo/contracts/operations';
import type { ScriptedStep } from '@repo/mocks/agent/scripted-scenario';
import { expect, it } from 'vitest';
import { emptySessionInput } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { steeringScenario } from '#mocks/conversation-agent';
import { runOperation } from '#mocks/operations';
import {
  delegationJourney,
  holdSession,
  startDelegated,
} from '#mocks/session-delegation';

// A skill only a person may invoke: the repository's own, which the destination Agent advertises as a Slash command.
const implement = {
  name: 'implement',
  description: 'Implement an issue test-first, then review it',
  hint: 'issue',
};

const advertise: ScriptedStep = {
  type: 'update',
  update: {
    sessionUpdate: 'available_commands_update',
    availableCommands: [
      {
        name: implement.name,
        description: implement.description,
        input: { hint: implement.hint },
      },
    ],
  },
};

const first = '/implement #12345';

const second = '/implement #54321';

const busyCommand = '/implement #7';

const typed = (text: string): { type: 'text'; text: string }[] => [
  { type: 'text', text },
];

it('runs a user-invoked skill as the person would type it when an Agent starts a Session with its Slash command, then lists it', async () => {
  const invoked: PromptRequest[] = [];

  const { host, caller } = await delegationJourney({
    replies: [
      { prompt: first, steps: [advertise], requests: invoked },
      { prompt: second, requests: invoked },
    ],
  });

  const destination = SessionNewOutput.parse(
    OperationExecution.parse(
      await runOperation(caller.caller.operations, {
        id: 'session.new',
        params: { ...emptySessionInput, prompt: typed(first) },
        wait: true,
      }),
    ).result,
  );

  await waitForAcpSessionIdle(host, destination.sessionId);
  expect(invoked.map(({ prompt }) => prompt)).toEqual([typed(first)]);

  const page = await host.caller.feed.page({
    ...destination,
    direction: 'tail',
  });

  expect(page.rows).toContainEqual(
    expect.objectContaining({
      sessionUpdate: 'prompt_message',
      content: typed(first),
      _meta: {
        argo: {
          sender: expect.objectContaining({
            type: 'session',
            sessionId: caller.sessionId,
          }),
        },
      },
    }),
  );

  // The Session's own list, and the Project's for the caller's Agent, which the Session's report saved.
  await expect(
    runOperation(caller.caller.operations, {
      id: 'session.listSlashCommands',
      params: destination,
    }),
  ).resolves.toEqual({
    projectId: emptySessionInput.projectId,
    agent: emptySessionInput.agent,
    commands: [implement],
  });
  await expect(
    runOperation(caller.caller.operations, {
      id: 'session.listSlashCommands',
      params: {},
    }),
  ).resolves.toMatchObject({ commands: [implement] });

  await runOperation(caller.caller.operations, {
    id: 'session.prompt',
    params: { ...destination, prompt: typed(second) },
    wait: true,
  });
  await waitForAcpSessionIdle(host, destination.sessionId);
  expect(invoked.map(({ prompt }) => prompt)).toEqual([
    typed(first),
    typed(second),
  ]);
}, 30_000);

it('waits for its own Turn rather than steering when an Agent sends a Slash command to a busy Session', async () => {
  const release = Promise.withResolvers<void>();
  const steered = Promise.withResolvers<unknown>();
  const invoked: PromptRequest[] = [];
  const held = 'Keep working';

  const journey = await delegationJourney({
    replies: [
      { prompt: held, steps: [{ type: 'gate', waitFor: release.promise }] },
      { prompt: busyCommand, requests: invoked },
    ],
    agent: steeringScenario(steered, true),
  });

  const { sessionId } = await startDelegated(journey);

  await holdSession(journey, sessionId);

  const queued = OperationExecution.parse(
    await runOperation(journey.caller.caller.operations, {
      id: 'session.prompt',
      params: { sessionId, prompt: typed(busyCommand) },
    }),
  );

  expect(queued).toMatchObject({
    result: { status: 'queued', notSteered: null },
  });

  const waited = journey.caller.caller.operations.wait.mutate({
    id: queued.id,
  });

  release.resolve();
  expect(await waited).toMatchObject({ status: 'settled' });
  expect(invoked.map(({ prompt }) => prompt)).toEqual([typed(busyCommand)]);
}, 30_000);
