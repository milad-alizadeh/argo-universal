import { afterEach, expect, it } from 'vitest';
import { createActor, fromCallback, type Actor } from 'xstate';
import type { ConversationEvent } from './conversation-types';
import type { ConnectionWatch, SessionWatch } from './conversation-watchers';
import { conversationMachine } from './conversation.machine';
import { FakeConversationProvider } from './fake-provider';
import { heldSpeechTiming } from './held-speech';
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

const released = { timeout: heldSpeechTiming.silenceMs + 2000 };

let voice: Actor<typeof machine> | undefined;

afterEach(() => {
  voice?.stop();
  voice = undefined;
});

type Call = {
  provider: FakeConversationProvider;
  happen: (happening: SessionHappening) => void;
  spoken: () => string[];
  stored: () => string[];
};

// A connected call whose Session reports what a test makes happen.
async function connected(): Promise<Call> {
  const provider = new FakeConversationProvider({ connect: 'manual' });
  const listeners: ((happening: SessionHappening) => void)[] = [];
  const log: string[] = [];

  const sessions: ConversationSessions = {
    ...detachedSessions,
    watch: (_sessionId, listener) => {
      listeners.push(listener);

      return (): void => {};
    },
  };

  voice = createActor(machine, {
    input: {
      provider,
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

const checkInWords = 'Check-in: CI is green.';

const notificationWords = 'The background task finished.';

// A Schedule's Prompt started a Turn, and its Agent answered.
function checkIn(call: Call): void {
  call.happen({
    type: 'agent.message',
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
  type: 'agent.message',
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

it('says a Permission request while the person is speaking', async () => {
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

  await expect
    .poll(call.spoken)
    .toEqual([expect.stringContaining('Run npm run deploy')]);
});

it('says a failed Turn while the person is speaking', async () => {
  const call = await connected();

  call.provider.call.personSpeaking('Hang on');
  call.happen({
    type: 'turn.ended',
    stopReason: 'end_turn',
    error: 'Out of credits',
  });

  await expect.poll(call.spoken).toEqual([relayWords.failed('Out of credits')]);
});

it('keeps a held result a Read-out, so the voice saying it is not stored', async () => {
  const call = await connected();

  call.provider.call.personSpeaking(opening);
  checkIn(call);
  call.provider.call.personSays(finished);
  await expect.poll(call.spoken, released).toContain(checkInWords);
  const storedBefore = call.stored().length;

  call.provider.call.voiceSays(checkInWords, 'voice-2');

  expect(call.stored()).toHaveLength(storedBefore);
});
