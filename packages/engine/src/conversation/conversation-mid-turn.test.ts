import { afterEach, expect, it, vi } from 'vitest';
import { createActor, fromCallback, type Actor } from 'xstate';
import type { ConversationEvent } from './conversation-types';
import type { ConnectionWatch, SessionWatch } from './conversation-watchers';
import { conversationMachine } from './conversation.machine';
import { FakeConversationProvider } from './fake-provider';
import { heldSpeechTiming } from './held-speech';
import { providersOf } from './providers/conversation-providers';
import { LinkReader } from './providers/gpt-live/link-events';
import { relayWords } from './relay-words';
import {
  detachedSessions,
  type ConversationSessions,
  type SessionHappening,
} from './session-link';

/*
 * The person talks in long turns with pauses mid-sentence. GPT-Live ends their turn at each pause and its voice
 * backchannels ("Mm-hmm") before they carry on. News must never start while the person is in their turn.
 * The frames below take GPT-Live's recorded shape (mocks/gpt-live-frames.ts) and pass through the real LinkReader.
 */

const stub = <Input>(): ReturnType<
  typeof fromCallback<ConversationEvent, Input>
> => fromCallback<ConversationEvent, Input>((): (() => void) => (): void => {});

const machine = conversationMachine.provide({
  actors: {
    watchSession: stub<SessionWatch>(),
    watchConnection: stub<ConnectionWatch>(),
  },
});

let voice: Actor<typeof machine> | undefined;

afterEach(() => {
  voice?.stop();
  voice = undefined;
  vi.useRealTimers();
});

type Call = {
  // One control-link text frame, as GPT-Live sends it.
  frame: (frame: string) => void;
  happen: (happening: SessionHappening) => void;
  spoken: () => string[];
  background: () => string[];
};

async function connected(): Promise<Call> {
  const provider = new FakeConversationProvider({ connect: 'manual' });
  const listeners: ((happening: SessionHappening) => void)[] = [];

  const sessions: ConversationSessions = {
    ...detachedSessions,
    watch: (_sessionId, listener) => {
      listeners.push(listener);

      return (): void => {};
    },
  };

  voice = createActor(machine, {
    input: {
      providers: providersOf(provider),
      briefing: () => '',
      idleMs: 600_000,
      log: () => {},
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
  vi.useFakeTimers();

  const reader = new LinkReader();

  const sent = (delivery: string): string[] =>
    provider.call.sent
      .filter((said) => said.delivery === delivery)
      .map(({ text }) => text);

  return {
    frame: (frame): void => {
      for (const event of reader.read(frame)) provider.call.emit(event);
    },
    happen: (happening): void => {
      for (const listener of listeners) listener(happening);
    },
    spoken: () => sent('speak'),
    background: () => sent('background'),
  };
}

type Turn = {
  type: 'turn.created' | 'turn.done';
  role: 'user' | 'assistant';
  id: string;
  transcript: string;
};

const turn = ({ type, role, id, transcript }: Turn): string =>
  JSON.stringify({ type, turn: { id, role, transcript } });

const personOpens = (id: string, transcript = ''): string =>
  turn({ type: 'turn.created', role: 'user', id, transcript });

const personDone = (id: string, transcript: string): string =>
  turn({ type: 'turn.done', role: 'user', id, transcript });

// The voice fills a pause in the person's turn with a short acknowledgement.
function backchannel(call: Call, id: string): void {
  const said = { role: 'assistant', id, transcript: ' Mm-hmm.' } as const;

  call.frame(turn({ type: 'turn.created', ...said }));
  vi.advanceTimersByTime(600);
  call.frame(turn({ type: 'turn.done', ...said }));
}

const sheetFinished: SessionHappening = {
  type: 'started.ended',
  title: 'Fix the sheet',
  last: 'The sheet is fixed',
  stopReason: 'end_turn',
  error: null,
};

const sheetWords = relayWords.startedFinished(
  'Fix the sheet',
  'The sheet is fixed',
);

it('says nothing while the person speaks, before any of their words are transcribed', async () => {
  const call = await connected();

  call.frame(personOpens('p1'));
  call.happen(sheetFinished);
  vi.advanceTimersByTime(500);

  expect(call.spoken()).toEqual([]);
});

it('holds news through a pause mid-sentence that the voice fills with a backchannel', async () => {
  const call = await connected();

  call.frame(personOpens('p1', ' So what I want, um,'));
  call.frame(personDone('p1', ' So what I want, um,'));
  backchannel(call, 'v1');
  call.happen(sheetFinished);
  vi.advanceTimersByTime(1500);
  expect(call.spoken()).toEqual([]);

  call.frame(personOpens('p2', ' is a chart of the sales.'));
  vi.advanceTimersByTime(1500);
  call.frame(personDone('p2', ' is a chart of the sales.'));
  expect(call.spoken()).toEqual([]);

  vi.advanceTimersByTime(heldSpeechTiming.quietMs);
  expect(call.spoken()).toEqual([sheetWords]);
});

it('holds the answer to an earlier request until the person finishes their turn', async () => {
  const call = await connected();

  call.frame(personOpens('p1', ' And another thing I noticed is'));
  call.happen({
    type: 'agent.message',
    id: 'm1',
    text: '[COMPLETE] The tests pass.',
    turnless: false,
    voicePrompted: true,
  });
  vi.advanceTimersByTime(500);
  expect(call.spoken()).toEqual([]);

  call.frame(personDone('p1', ' And another thing I noticed is the header.'));
  vi.advanceTimersByTime(heldSpeechTiming.quietMs);
  expect(call.spoken()).toEqual(['The tests pass.']);
});

it('holds a Permission request and a failed Turn until the person finishes their turn', async () => {
  const call = await connected();

  call.frame(personOpens('p1', ' Hang on, let me think'));
  call.happen({
    type: 'permission.waiting',
    requestId: 'r1',
    agent: 'Claude',
    title: 'Run npm run deploy',
    kind: 'execute',
    target: null,
  });
  call.happen({
    type: 'turn.ended',
    stopReason: 'end_turn',
    error: 'Out of credits',
  });
  vi.advanceTimersByTime(500);
  expect(call.spoken()).toEqual([]);

  call.frame(personDone('p1', ' Hang on, let me think.'));
  vi.advanceTimersByTime(heldSpeechTiming.quietMs);
  expect(call.spoken()).toEqual([
    expect.stringContaining('Run npm run deploy'),
    relayWords.failed('Out of credits'),
  ]);
});

it('keeps news that waited too long as background instead of saying it', async () => {
  const call = await connected();

  call.frame(personOpens('p1', ' Let me walk you through it'));
  call.happen(sheetFinished);

  for (let second = 0; second * 1000 < heldSpeechTiming.staleMs; second += 1) {
    call.frame(
      JSON.stringify({ type: 'turn.delta', turn_id: 'p1', delta: ' and' }),
    );
    vi.advanceTimersByTime(1000);
  }

  call.frame(personDone('p1', ' Let me walk you through it.'));
  vi.advanceTimersByTime(heldSpeechTiming.quietMs);

  expect(call.spoken()).toEqual([]);
  expect(call.background()).toContain(sheetWords);
});
