import type { ScriptedStep } from '@repo/mocks/agent/scripted-scenario';
import { describe, expect, it } from 'vitest';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import {
  build,
  calling,
  spoken,
  startSession,
  type Calling,
} from '#mocks/conversation-started';
import { relayWords } from './relay-words';

const deploy = 'Run npm run deploy';

const askedPermission = `permission: ${deploy}`;

const question = 'Which lights should the dashboard control?';

const save = 'Save the dashboard?';

const permission: ScriptedStep = {
  type: 'permission',
  request: {
    toolCall: { toolCallId: 'deploy', title: deploy },
    options: [
      { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
      { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
    ],
  },
};

const elicitation = (message: string, withDefault: boolean): ScriptedStep => ({
  type: 'elicitation',
  request: {
    mode: 'form',
    message,
    requestedSchema: {
      type: 'object',
      properties: withDefault
        ? { name: { type: 'string', default: 'lights' } }
        : { answer: { type: 'string', title: 'Answer' } },
      required: withDefault ? ['name'] : undefined,
    },
  },
});

const pillQuestion = 'How should the pill slide?';

const measureFirst = 'Measure first (Recommended)';

// A question with options, shaped as Claude's AskUserQuestion reaches Argo: one choice and an optional "Other".
const choice: ScriptedStep = {
  type: 'elicitation',
  request: {
    mode: 'form',
    message: pillQuestion,
    requestedSchema: {
      type: 'object',
      properties: {
        question_0: {
          type: 'string',
          title: 'Pill engine',
          oneOf: [
            { const: measureFirst, title: measureFirst },
            { const: 'Own navigator', title: 'Own navigator' },
          ],
        },
        question_0_custom: { type: 'string', title: 'Other' },
      },
    },
  },
};

const timing = { timeout: 30000 };

const poll = { timeout: 10000 };

const childrenOf = async (call: Calling): Promise<string[]> => {
  const listed = await call.journey.host.caller.session.list({
    archived: false,
  });

  return listed.sessions
    .filter(
      (session) => session.startedBySessionId === call.journey.caller.sessionId,
    )
    .map((session) => session.sessionId);
};

const oneChild = async (call: Calling): Promise<string> => {
  await expect.poll(async () => (await childrenOf(call)).length, poll).toBe(1);

  const [child] = await childrenOf(call);

  if (!child) throw new Error('The Started Session was not listed');

  return child;
};

const answer = (call: Calling, words: string, turnId: string): void => {
  call.provider.call.requestWork(`answer-${turnId}`, words, turnId);
  call.provider.call.personSays(words, turnId);
};

const replyTo = (call: Calling, turnId: string) => (): string | undefined =>
  call.provider.call.sent.find(
    (say) => say.kind === 'reply' && say.requestId === `answer-${turnId}`,
  )?.text;

const permissionWaiting = async (
  call: Calling,
  sessionId: string,
): Promise<boolean> => {
  const snapshot = await waitForAcpSnapshot(
    call.journey.host,
    sessionId,
    () => true,
  );

  return snapshot.pendingPermission !== null;
};

const stillWaiting = async (
  call: Calling,
  ids: readonly string[],
): Promise<number> => {
  const waiting = await Promise.all(
    ids.map((id) => permissionWaiting(call, id)),
  );

  return waiting.filter(Boolean).length;
};

const elicitationWaiting = async (
  call: Calling,
  sessionId: string,
): Promise<boolean> => {
  const snapshot = await waitForAcpSnapshot(
    call.journey.host,
    sessionId,
    () => true,
  );

  return snapshot.pendingElicitation !== null;
};

const matching = (text: string): RegExp =>
  new RegExp(text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`));

const waitUntilSpoken = async (call: Calling, text: string): Promise<void> => {
  await expect
    .poll(spoken(call), poll)
    .toContainEqual(expect.stringMatching(matching(text)));
};

describe('a Spoken answer to a Started Session', timing, () => {
  it('allows its Permission request once, through the click', async () => {
    const call = await calling([{ prompt: build, steps: [permission] }]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, askedPermission);
    answer(call, 'Yes, allow it', 'turn-allow');

    await expect
      .poll(replyTo(call, 'turn-allow'), poll)
      .toBe(relayWords.allowedOnce(deploy));
    await waitForAcpSnapshot(
      call.journey.host,
      child,
      (snapshot) => snapshot.pendingPermission === null,
    );
  });

  it('rejects its Permission request once', async () => {
    const call = await calling([{ prompt: build, steps: [permission] }]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, askedPermission);
    answer(call, 'No', 'turn-reject');

    await expect
      .poll(replyTo(call, 'turn-reject'), poll)
      .toBe(relayWords.rejected(deploy));
    await waitForAcpSnapshot(
      call.journey.host,
      child,
      (snapshot) => snapshot.pendingPermission === null,
    );
  });

  it('declines an Elicitation', async () => {
    const call = await calling([
      { prompt: build, steps: [elicitation(question, false)] },
    ]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, question);
    answer(call, 'No', 'turn-no');

    await expect
      .poll(replyTo(call, 'turn-no'), poll)
      .toBe(relayWords.rejected(question));
    await waitForAcpSnapshot(
      call.journey.host,
      child,
      (snapshot) => snapshot.pendingElicitation === null,
    );
  });

  it('answers a question with the option the person names', async () => {
    const call = await calling([{ prompt: build, steps: [choice] }]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(
      call,
      'Measure first (Recommended), or Own navigator',
    );
    answer(call, 'Measure first', 'turn-pick');

    await expect
      .poll(replyTo(call, 'turn-pick'), poll)
      .toBe(relayWords.chose(pillQuestion, measureFirst));
    await waitForAcpSnapshot(
      call.journey.host,
      child,
      (snapshot) => snapshot.pendingElicitation === null,
    );
  });

  it('leaves an Elicitation on screen when the form has no defaults', async () => {
    const call = await calling([
      { prompt: build, steps: [elicitation(question, false)] },
    ]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, question);
    answer(call, 'Yes', 'turn-yes');

    await expect
      .poll(replyTo(call, 'turn-yes'), poll)
      .toBe(relayWords.answerOnScreen(question));
    expect(await elicitationWaiting(call, child)).toBe(true);
  });

  it('accepts an Elicitation whose required fields already have defaults', async () => {
    const call = await calling([
      { prompt: build, steps: [elicitation(save, true)] },
    ]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, save);
    answer(call, 'Yes', 'turn-save');

    await expect
      .poll(replyTo(call, 'turn-save'), poll)
      .toBe(relayWords.allowedOnce(save));
    await waitForAcpSnapshot(
      call.journey.host,
      child,
      (snapshot) => snapshot.pendingElicitation === null,
    );
  });

  it('applies nothing for always allow', async () => {
    const call = await calling([{ prompt: build, steps: [permission] }]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, askedPermission);
    answer(call, 'Always allow it', 'turn-always');

    await expect
      .poll(replyTo(call, 'turn-always'), poll)
      .toBe(relayWords.alwaysAllowOnScreen(deploy));
    expect(await permissionWaiting(call, child)).toBe(true);
  });

  it('applies nothing when the words ask for more than an answer', async () => {
    const call = await calling([{ prompt: build, steps: [permission] }]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, askedPermission);
    answer(call, 'Yes, deploy the docs too', 'turn-more');

    await expect
      .poll(replyTo(call, 'turn-more'), poll)
      .toBe(`${relayWords.startedStillWaiting(deploy)} ${relayWords.started}`);
    expect(await permissionWaiting(call, child)).toBe(true);
  });

  it('does not repeat the waiting request to a request for work without an answer word', async () => {
    const call = await calling([{ prompt: build, steps: [permission] }]);

    startSession(call);
    const child = await oneChild(call);
    await waitUntilSpoken(call, askedPermission);
    answer(call, 'What session is this?', 'turn-ask');

    await expect.poll(replyTo(call, 'turn-ask'), poll).toBe(relayWords.started);
    expect(await permissionWaiting(call, child)).toBe(true);
  });

  it('answers only the request the voice asked about when two are waiting', async () => {
    const call = await calling([{ prompt: build, steps: [permission] }]);

    startSession(call);
    startSession(call);
    await expect
      .poll(async () => (await childrenOf(call)).length, poll)
      .toBe(2);
    const ids = await childrenOf(call);
    await waitUntilSpoken(call, 'also waiting');
    answer(call, 'Yes', 'turn-one');

    await expect
      .poll(replyTo(call, 'turn-one'), poll)
      .toBe(relayWords.allowedOnce(deploy));
    await expect.poll(() => stillWaiting(call, ids), poll).toBe(1);
  });
});
