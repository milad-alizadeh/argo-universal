import { expect, it, vi } from 'vitest';
import { AgentRelay } from './agent-relay';
import type { VoiceSay } from './conversation-types';
import { relayWords } from './relay-words';
import type {
  ConversationSessions,
  PromptOutcome,
  SessionHappening,
} from './session-link';

type Heard = { said: VoiceSay[] };

const replies = (heard: Heard): string[] =>
  heard.said.flatMap((say) => (say.kind === 'reply' ? [say.text] : []));

const told = (heard: Heard): string =>
  heard.said
    .flatMap((say) => (say.kind === 'tell' ? [say.text] : []))
    .join('\n');

const started = (): PromptOutcome => ({
  status: 'started',
  started: Promise.resolve(true),
  ended: Promise.resolve('turn'),
});

const deploy = 'Run npm run deploy';

const settled = (sessionId: string, requestId: string): SessionHappening => ({
  type: 'started.settled',
  sessionId,
  requestId,
});

const lights = 'Which lights should the dashboard control?';

const permission = (
  sessionId: string,
  requestId: string,
): SessionHappening => ({
  type: 'started.waiting',
  sessionId,
  requestId,
  title: 'Lights',
  request: 'permission',
  what: deploy,
  accepts: true,
  choices: [],
});

const elicitation = (
  accepts: boolean,
  choices: string[] = [],
): SessionHappening => ({
  type: 'started.waiting',
  sessionId: 'child',
  requestId: 'e1',
  title: 'Lights',
  request: 'elicitation',
  what: lights,
  accepts,
  choices,
});

const livingRoom = 'Living room';

const rooms = ['Kitchen (Recommended)', livingRoom];

const ownPermission: SessionHappening = {
  type: 'permission.waiting',
  requestId: 'own',
  agent: 'Codex',
  title: deploy,
  kind: 'execute',
  target: null,
};

type Answering = {
  relay: AgentRelay;
  heard: Heard;
  answer: ReturnType<typeof vi.fn<ConversationSessions['answer']>>;
  answerElicitation: ReturnType<
    typeof vi.fn<ConversationSessions['answerElicitation']>
  >;
  prompt: ReturnType<typeof vi.fn<ConversationSessions['prompt']>>;
};

function answering(
  elicitationOutcome: 'answered' | 'needs-screen' = 'answered',
): Answering {
  const heard: Heard = { said: [] };

  const answer = vi.fn<ConversationSessions['answer']>(() =>
    Promise.resolve('answered'),
  );

  const answerElicitation = vi.fn<ConversationSessions['answerElicitation']>(
    () => Promise.resolve(elicitationOutcome),
  );

  const prompt = vi.fn<ConversationSessions['prompt']>(() =>
    Promise.resolve(started()),
  );

  const sessions: ConversationSessions = {
    prompt,
    stop: () => Promise.resolve(false),
    answer,
    answerElicitation,
    watch: () => (): void => {},
    notice: () => {},
    capture: () => Promise.reject(new Error('No capture in this test')),
  };

  const relay = new AgentRelay(
    sessions,
    { sessionId: 's1' },
    {
      speak: (say): number => heard.said.push(say),
      turnsRunning: (): void => {},
      hangUp: (): void => {},
    },
  );

  return { relay, heard, answer, answerElicitation, prompt };
}

async function say(
  relay: AgentRelay,
  words: string,
  turnId: string,
): Promise<void> {
  relay.personSaid({ id: turnId, text: words, final: true });
  await relay.request(`answer-${turnId}`, words, turnId);
}

it('allows the Started Session whose request the voice asked about', async () => {
  const { relay, heard, answer } = answering();

  relay.happened(permission('child', 'p1'));
  await say(relay, 'Yes', 't1');

  expect(told(heard)).toContain(`permission: ${deploy}`);
  expect(answer).toHaveBeenCalledWith('child', 'p1', 'allow_once');
  expect(replies(heard)).toContain(relayWords.allowedOnce(deploy));
});

it('applies a yes to the open request when another is also waiting', async () => {
  const { relay, heard, answer } = answering();

  relay.happened(permission('child-1', 'p1'));
  relay.happened(permission('child-2', 'p2'));
  await say(relay, 'Yes', 't1');

  expect(told(heard)).toContain('also waiting');
  expect(answer).toHaveBeenCalledTimes(1);
  expect(answer).toHaveBeenCalledWith('child-1', 'p1', 'allow_once');
});

it('asks again after the open request settles, and the next yes answers that one', async () => {
  const { relay, answer } = answering();

  relay.happened(permission('child-1', 'p1'));
  relay.happened(permission('child-2', 'p2'));
  await say(relay, 'Yes', 't1');
  answer.mockClear();
  relay.happened(settled('child-1', 'p1'));
  await say(relay, 'Yes', 't2');

  expect(answer).toHaveBeenCalledWith('child-2', 'p2', 'allow_once');
});

it('does not let a yes from before the new announcement answer the next request', async () => {
  const { relay, heard, answer } = answering();

  relay.happened(permission('child-1', 'p1'));
  relay.happened(permission('child-2', 'p2'));
  relay.personSaid({ id: 't1', text: 'Yes', final: true });
  relay.happened(settled('child-1', 'p1'));
  await relay.request('r1', 'Yes', 't1');

  expect(answer).not.toHaveBeenCalled();
  expect(replies(heard).join('\n')).toContain('did not hear');
});

it("lets the call's own Permission request take the spoken answer", async () => {
  const { relay, answer } = answering();

  relay.happened(permission('child', 'p1'));
  relay.happened(ownPermission);
  await say(relay, 'Yes', 't1');

  expect(answer).toHaveBeenCalledWith('s1', 'own', 'allow_once');

  answer.mockClear();
  relay.happened({ type: 'permission.settled', requestId: 'own' });
  await say(relay, 'No', 't2');

  expect(answer).toHaveBeenCalledWith('child', 'p1', 'reject_once');
});

it('declines a Started Session Elicitation and does not answer a Permission request', async () => {
  const { relay, heard, answer, answerElicitation } = answering();

  relay.happened(elicitation(false));
  await say(relay, 'No', 't1');

  expect(answer).not.toHaveBeenCalled();
  expect(answerElicitation).toHaveBeenCalledWith('child', 'e1', 'reject');
  expect(replies(heard)).toContain(relayWords.rejected(lights));
});

it('leaves an Elicitation on screen when allow cannot fill the form', async () => {
  const { relay, heard, answerElicitation } = answering('needs-screen');

  relay.happened(elicitation(false));
  await say(relay, 'Yes', 't1');

  expect(answerElicitation).toHaveBeenCalledWith('child', 'e1', 'allow');
  expect(replies(heard)).toContain(relayWords.answerOnScreen(lights));
});

it('applies nothing for always allow', async () => {
  const { relay, heard, answer, answerElicitation } = answering();

  relay.happened(permission('child', 'p1'));
  await relay.request('r1', 'Always allow it', 't1');

  expect(answer).not.toHaveBeenCalled();
  expect(answerElicitation).not.toHaveBeenCalled();
  expect(replies(heard)).toContain(relayWords.alwaysAllowOnScreen(deploy));
});

it('ignores a yes heard before the request was announced', async () => {
  const { relay, heard, answer } = answering();

  relay.personSaid({ id: 't1', text: 'Yes', final: true });
  relay.happened(permission('child', 'p1'));
  await relay.request('r1', 'Yes', 't1');

  expect(answer).not.toHaveBeenCalled();
  expect(replies(heard).join('\n')).toContain('did not hear');
});

it('names a settled Elicitation as a question, and applies nothing', async () => {
  const { relay, heard, answerElicitation } = answering();

  relay.happened(elicitation(false));
  relay.happened(settled('child', 'e1'));
  await say(relay, 'No', 't1');

  expect(answerElicitation).not.toHaveBeenCalled();
  expect(replies(heard)).toContain(relayWords.questionSettled(lights));
});

it('sends extra words as a request for work', async () => {
  const { relay, answer, prompt } = answering();

  relay.happened(permission('child', 'p1'));
  await relay.request('r1', 'Yes, deploy the docs too', 't1');

  expect(answer).not.toHaveBeenCalled();
  expect(prompt).toHaveBeenCalled();
});

it('tells the voice the options of a question', () => {
  const { relay, heard } = answering();

  relay.happened(elicitation(false, rooms));

  expect(told(heard)).toContain('Kitchen (Recommended), or Living room');
});

it('picks the option the person names', async () => {
  const { relay, heard, answerElicitation, prompt } = answering();

  relay.happened(elicitation(false, rooms));
  await say(relay, 'The living room one', 't1');

  expect(answerElicitation).toHaveBeenCalledWith('child', 'e1', {
    choose: livingRoom,
  });
  expect(prompt).not.toHaveBeenCalled();
  expect(replies(heard)).toContain(relayWords.chose(lights, livingRoom));
});

it('applies nothing for a yes to a question with options, and asks which one', async () => {
  const { relay, heard, answerElicitation } = answering();

  relay.happened(elicitation(false, rooms));
  await say(relay, 'Yes', 't1');

  expect(answerElicitation).not.toHaveBeenCalled();
  expect(replies(heard)).toContain(relayWords.pickAChoice(lights, rooms));
});

it('declines a question with options on a spoken reject', async () => {
  const { relay, answerElicitation } = answering();

  relay.happened(elicitation(false, rooms));
  await say(relay, 'Rejected', 't1');

  expect(answerElicitation).toHaveBeenCalledWith('child', 'e1', 'reject');
});

it("applies the option in the person's final words", async () => {
  const { relay, heard, answerElicitation } = answering();

  relay.happened(elicitation(false, rooms));
  relay.personSaid({ id: 't1', text: livingRoom, final: true });
  await relay.request('r1', 'Kitchen', 't1');

  expect(answerElicitation).toHaveBeenCalledWith('child', 'e1', {
    choose: livingRoom,
  });
  expect(replies(heard)).toContain(relayWords.chose(lights, livingRoom));
});
