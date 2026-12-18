import { afterEach, expect, it, vi } from 'vitest';
import { createActor, fromCallback, type Actor } from 'xstate';
import type { ConversationEvent } from './conversation-types';
import type { ConnectionWatch, SessionWatch } from './conversation-watchers';
import { conversationMachine } from './conversation.machine';
import { FakeConversationProvider } from './fake-provider';
import { heldSpeechTiming } from './held-speech';
import { providersOf } from './providers/conversation-providers';
import { relayWords } from './relay-words';
import {
  detachedSessions,
  type ConversationSessions,
  type SessionHappening,
} from './session-link';

const stub = <Input>(): ReturnType<
  typeof fromCallback<ConversationEvent, Input>
> => fromCallback<ConversationEvent, Input>((): (() => void) => (): void => {});

// The machine with its real provider call and relay; only the Session and App watchers are stubbed.
const machine = conversationMachine.provide({
  actors: {
    watchSession: stub<SessionWatch>(),
    watchConnection: stub<ConnectionWatch>(),
  },
});

const released = { timeout: heldSpeechTiming.quietMs + 2000 };

let voice: Actor<typeof machine> | undefined;

afterEach(() => {
  voice?.stop();
  voice = undefined;
  vi.useRealTimers();
});

type Call = {
  provider: FakeConversationProvider;
  happen: (happening: SessionHappening) => void;
  spoken: () => string[];
  stored: () => string[];
};

// A connected call whose Session reports what a test makes happen.
async function connected(prompt = detachedSessions.prompt): Promise<Call> {
  const provider = new FakeConversationProvider({ connect: 'manual' });
  const listeners: ((happening: SessionHappening) => void)[] = [];
  const log: string[] = [];

  const sessions: ConversationSessions = {
    ...detachedSessions,
    prompt,
    watch: (_sessionId, listener) => {
      listeners.push(listener);

      return (): void => {};
    },
  };

  voice = createActor(machine, {
    input: {
      providers: providersOf(provider),
      briefing: () => '',
      idleMs: 60_000,
      log: (line) => log.push(line),
      now: Date.now,
      sessionOpen: () => true,
    },
  }).start();
  voice.send({ type: 'sessions.attach', sessions });
  voice.send({
    type: 'call.start',
    conversationId: 'call-1',
    sessionId: 's1',
    offer: 'offer',
  });
  await expect.poll(() => provider.calls.length).toBe(1);
  provider.call.connect();

  return {
    provider,
    happen: (happening): void => {
      for (const listener of listeners) listener(happening);
    },
    spoken: () =>
      provider.call.sent
        .filter(({ delivery }) => delivery === 'speak')
        .map(({ text }) => text),
    // Final words the machine tried to store; this test has no Feed, so each attempt is logged as rejected.
    stored: () => log.filter((line) => line.includes('could not write')),
  };
}

const dashboardBuilt: SessionHappening = {
  type: 'started.ended',
  title: 'Build the dashboard',
  last: 'Dashboard built',
  stopReason: 'end_turn',
  error: null,
};

const builtWords = relayWords.startedFinished(
  'Build the dashboard',
  'Dashboard built',
);

const agentMessage = 'agent.message';

const checkInWords = 'Check-in: CI is green.';

const notificationWords = 'The background task finished.';

// A Schedule's Prompt started a Turn, and its Agent answered.
function checkIn(call: Call): void {
  call.happen({
    type: agentMessage,
    id: 'm1',
    text: `[COMPLETE] ${checkInWords}`,
    turnless: false,
  });
  call.happen({ type: 'turn.ended', stopReason: 'end_turn', error: null });
}

// The person's sentence, as heard while they say it and once they finish.
const opening = 'So what I want next is';

const finished = 'So what I want next is a chart.';

const notification: SessionHappening = {
  type: agentMessage,
  id: 'm2',
  text: `[COMPLETE] ${notificationWords}`,
  turnless: true,
};

it('holds news while the person is mid-sentence, and says it in order once they finish', async () => {
  const call = await connected();

  call.provider.call.personSpeaking(opening);
  call.happen(dashboardBuilt);
  checkIn(call);
  call.happen(notification);
  await Promise.resolve();
  expect(call.spoken()).toEqual([]);

  call.provider.call.personSays(finished);
  await expect
    .poll(call.spoken, released)
    .toEqual([builtWords, checkInWords, notificationWords]);
});

it('holds a scheduled update through the voice filler and releases it after the answer', async () => {
  const call = await connected();
  const provider = call.provider.call;

  vi.useFakeTimers();
  provider.personSays('When is the next update?');
  provider.emit({ type: 'speaking', speaking: true });
  checkIn(call);
  call.happen(notification);
  call.happen({
    type: agentMessage,
    id: 'm3',
    text: '[COMPLETE] The next update is at 12:19.',
    turnless: false,
    voicePrompted: true,
  });
  expect(call.spoken()).toEqual([]);

  vi.advanceTimersByTime(heldSpeechTiming.quietMs);
  expect(call.spoken()).toEqual(['The next update is at 12:19.']);

  provider.voiceSays('Checking quickly.');
  provider.emit({ type: 'speaking', speaking: false });
  vi.advanceTimersByTime(heldSpeechTiming.quietMs);
  expect(call.spoken()).toEqual([
    'The next update is at 12:19.',
    checkInWords,
    notificationWords,
  ]);
});

it('accepts a short answer to a held question only after handing it over', async () => {
  const prompt = vi.fn<ConversationSessions['prompt']>(detachedSessions.prompt);
  const call = await connected(prompt);
  const provider = call.provider.call;
  vi.useFakeTimers();
  provider.emit({ type: 'speaking', speaking: true });
  call.happen({
    ...notification,
    text: '[COMPLETE] Should I run the checks?',
  });

  provider.emit({ type: 'person.turn.completed', id: 'first', text: 'Okay' });
  expect(prompt).not.toHaveBeenCalled();

  provider.emit({ type: 'speaking', speaking: false });
  vi.advanceTimersByTime(heldSpeechTiming.quietMs);
  expect(call.spoken()).toEqual(['Should I run the checks?']);

  provider.emit({ type: 'person.turn.completed', id: 'second', text: 'Yes' });
  expect(prompt).toHaveBeenCalledOnce();
});

it('says a Permission request once the person finishes speaking', async () => {
  const call = await connected();

  call.provider.call.personSpeaking('Hang on');
  call.happen({
    type: 'permission.waiting',
    requestId: 'p1',
    agent: 'Claude',
    title: 'Run npm run deploy',
    kind: 'execute',
    target: null,
  });
  await Promise.resolve();
  expect(call.spoken()).toEqual([]);

  call.provider.call.personSays('Hang on.');
  await expect
    .poll(call.spoken, released)
    .toEqual([expect.stringContaining('Run npm run deploy')]);
});

it('says a failed Turn once the person finishes speaking', async () => {
  const call = await connected();

  call.provider.call.personSpeaking('Hang on');
  call.happen({
    type: 'turn.ended',
    stopReason: 'end_turn',
    error: 'Out of credits',
  });
  await Promise.resolve();
  expect(call.spoken()).toEqual([]);

  call.provider.call.personSays('Hang on.');
  await expect
    .poll(call.spoken, released)
    .toEqual([relayWords.failed('Out of credits')]);
});

it('keeps a held result a Read-out, and does not store the voice saying it', async () => {
  const call = await connected();

  call.provider.call.personSpeaking(opening);
  checkIn(call);
  call.provider.call.personSays(finished);
  await expect.poll(call.spoken, released).toContain(checkInWords);
  const storedBefore = call.stored().length;

  call.provider.call.voiceSays(checkInWords, 'voice-2');

  expect(call.stored()).toHaveLength(storedBefore);
});
