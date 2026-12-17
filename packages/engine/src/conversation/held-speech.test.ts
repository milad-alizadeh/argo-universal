import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VoiceSay } from './conversation-types';
import { HeldSpeech, heldSpeechTiming } from './held-speech';
import type { ConversationProviderEvent } from './provider';

const { quietMs, stallMs, staleMs } = heldSpeechTiming;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const result = (text: string): VoiceSay => ({
  kind: 'result',
  text,
  delivery: 'speak',
});

const tell = (text: string, urgent?: boolean): VoiceSay =>
  urgent === undefined
    ? { kind: 'tell', text, delivery: 'speak' }
    : { kind: 'tell', text, delivery: 'speak', urgent };

const partial = (text: string, id = 'turn-1'): ConversationProviderEvent => ({
  type: 'person.transcript',
  id,
  text,
  final: false,
});

const final = (text: string, id = 'turn-1'): ConversationProviderEvent => ({
  type: 'person.transcript',
  id,
  text,
  final: true,
});

const completed = (text: string, id = 'turn-1'): ConversationProviderEvent => ({
  type: 'person.turn.completed',
  id,
  text,
});

type Holding = { held: HeldSpeech; said: VoiceSay[] };

function holding(): Holding {
  const said: VoiceSay[] = [];
  const held = new HeldSpeech((say) => said.push(say));

  return { held, said };
}

it('passes speech through while the person is silent', () => {
  const { held, said } = holding();

  held.say(result('Done.'));

  expect(said).toEqual([result('Done.')]);
});

it('holds a result and a tell while the person’s turn is open', () => {
  const { held, said } = holding();

  held.heard(partial('So what I want'));
  held.say(result('Check-in: CI is green.'));
  held.say(tell('The Session "Build" finished.'));

  expect(said).toEqual([]);
});

it('releases held speech in order once the turn completed and the silence passed', () => {
  const { held, said } = holding();

  const background: VoiceSay = {
    kind: 'tell',
    text: 'Progress',
    delivery: 'background',
  };

  held.heard(partial('So what I want'));
  held.say(background);
  held.say(result('First'));
  held.say(tell('Second'));
  held.heard(final('So what I want next.'));
  held.heard(completed('So what I want next.'));
  vi.advanceTimersByTime(quietMs - 1);
  expect(said).toEqual([]);

  vi.advanceTimersByTime(1);
  expect(said).toEqual([background, result('First'), tell('Second')]);
});

it('keeps holding when the person speaks again inside the silence', () => {
  const { held, said } = holding();

  held.heard(partial('One thing'));
  held.say(result('News'));
  held.heard(completed('One thing.'));
  vi.advanceTimersByTime(quietMs - 1);
  held.heard(partial('And another', 'turn-2'));
  vi.advanceTimersByTime(quietMs);
  expect(said).toEqual([]);

  held.heard(completed('And another.', 'turn-2'));
  vi.advanceTimersByTime(quietMs);
  expect(said).toEqual([result('News')]);
});

const reply: VoiceSay = {
  kind: 'reply',
  requestId: 'r1',
  text: 'Sent to the Agent.',
  delivery: 'speak',
};

const permission: VoiceSay = {
  kind: 'permission',
  text: 'Allow once, or reject?',
  delivery: 'speak',
};

const image: VoiceSay = {
  kind: 'image',
  image: { mimeType: 'image/png', data: 'png' },
};

it.each([
  ['a reply', reply],
  ['an image', image],
])('never holds %s, which answers the voice’s own call', (_name, say) => {
  const { held, said } = holding();

  held.heard(partial('Wait'));
  held.say(say);

  expect(said).toEqual([say]);
});

const failed = tell('The Agent’s Turn failed: out of credits', true);

it.each([
  ['a permission ask', permission],
  ['an urgent tell', failed],
])(
  'holds %s until the person is quiet, but not for the voice',
  (_name, say) => {
    const { held, said } = holding();

    held.heard(partial('Wait'));
    held.say(say);
    expect(said).toEqual([]);

    held.heard({ type: 'speaking', speaking: true });
    held.heard(completed('Wait.'));
    vi.advanceTimersByTime(quietMs);
    expect(said).toEqual([say]);
  },
);

it('holds from the moment the person starts speaking, before any words arrive', () => {
  const { held, said } = holding();

  held.heard({ type: 'person.speaking', speaking: true });
  held.say(result('News'));
  held.say(failed);
  expect(said).toEqual([]);

  held.heard({ type: 'person.speaking', speaking: false });
  vi.advanceTimersByTime(quietMs - 1);
  expect(said).toEqual([]);

  vi.advanceTimersByTime(1);
  expect(said).toEqual([result('News'), failed]);
});

it('waits for the quiet after the voice’s turn before saying news', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  held.heard({ type: 'speaking', speaking: false });
  vi.advanceTimersByTime(quietMs - 1);
  expect(said).toEqual([]);

  vi.advanceTimersByTime(1);
  expect(said).toEqual([result('News')]);
});

it('gives spoken news held past the stale mark to the voice as background', () => {
  const { held, said } = holding();

  held.heard(partial('Let me explain'));
  held.say(result('News'));
  held.say(failed);

  for (let waited = 0; waited < staleMs; waited += 1000) {
    held.heard(partial('and'));
    vi.advanceTimersByTime(1000);
  }

  held.heard(completed('Let me explain.'));
  vi.advanceTimersByTime(quietMs);
  expect(said).toEqual([
    { kind: 'tell', text: 'News', delivery: 'background' },
    failed,
  ]);
});

it('releases after the stall cap when the person’s turn never completes', () => {
  const { held, said } = holding();

  held.heard(partial('Hmm'));
  held.say(result('News'));
  vi.advanceTimersByTime(stallMs - 1);
  expect(said).toEqual([]);

  vi.advanceTimersByTime(1);
  expect(said).toEqual([result('News')]);
});

it('keeps holding after the voice finishes if the person is still speaking', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  held.heard(partial('Hang on'));
  held.heard({ type: 'speaking', speaking: false });
  expect(said).toEqual([]);

  held.heard(completed('Hang on.'));
  vi.advanceTimersByTime(quietMs);
  expect(said).toEqual([result('News')]);
});

it('holds through an interruption before the first words arrive', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  held.heard({ type: 'speaking', speaking: false, interrupted: true });
  expect(said).toEqual([]);

  held.heard(completed('Wait a moment.'));
  vi.advanceTimersByTime(quietMs);
  expect(said).toEqual([result('News')]);
});

it('drops held speech when the call ends', () => {
  const { held, said } = holding();

  held.heard(partial('Wait'));
  held.say(result('News'));
  held.close();
  vi.advanceTimersByTime(stallMs);

  expect(said).toEqual([]);
});

const voiceWords = (text: string): ConversationProviderEvent => ({
  type: 'voice.transcript',
  id: 'voice-1',
  text,
  final: false,
});

it('releases after the stall cap when the voice turn never ends', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  vi.advanceTimersByTime(stallMs + quietMs - 1);
  expect(said).toEqual([]);

  vi.advanceTimersByTime(1);
  expect(said).toEqual([result('News')]);
});

it('keeps holding while the voice is still saying words', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  vi.advanceTimersByTime(stallMs - 1);
  held.heard(voiceWords('Let me check'));
  vi.advanceTimersByTime(stallMs + quietMs - 1);
  expect(said).toEqual([]);

  vi.advanceTimersByTime(1);
  expect(said).toEqual([result('News')]);
});

it('waits for the person’s silence when the voice turn stalls during their turn', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  vi.advanceTimersByTime(stallMs - 1);
  held.heard(partial('Hang on'));
  vi.advanceTimersByTime(1);
  expect(said).toEqual([]);

  held.heard(completed('Hang on.'));
  vi.advanceTimersByTime(stallMs + quietMs);
  expect(said).toEqual([result('News')]);
});

it('drops held speech when the call ends during a voice turn', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  held.close();
  vi.advanceTimersByTime(stallMs);

  expect(said).toEqual([]);
});

it('still hands over a result that went stale, so its question is tracked', () => {
  const { held, said } = holding();
  const handedOver = vi.fn<() => void>();

  held.heard(partial('Let me explain'));
  held.say(result('Should I run the checks?'), handedOver);

  for (let waited = 0; waited < staleMs; waited += 1000) {
    held.heard(partial('and'));
    vi.advanceTimersByTime(1000);
  }

  held.heard(completed('Let me explain.'));
  vi.advanceTimersByTime(quietMs);
  expect(handedOver).toHaveBeenCalledOnce();
  expect(said).toEqual([
    { kind: 'tell', text: 'Should I run the checks?', delivery: 'background' },
  ]);
});
