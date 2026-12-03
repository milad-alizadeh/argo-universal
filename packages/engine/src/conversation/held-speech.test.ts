import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VoiceSay } from './conversation-types';
import { HeldSpeech, heldSpeechTiming } from './held-speech';
import type { ConversationProviderEvent } from './provider';

const { silenceMs, stallMs } = heldSpeechTiming;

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
  vi.advanceTimersByTime(silenceMs - 1);
  expect(said).toEqual([]);

  vi.advanceTimersByTime(1);
  expect(said).toEqual([background, result('First'), tell('Second')]);
});

it('keeps holding when the person speaks again inside the silence', () => {
  const { held, said } = holding();

  held.heard(partial('One thing'));
  held.say(result('News'));
  held.heard(completed('One thing.'));
  vi.advanceTimersByTime(silenceMs - 1);
  held.heard(partial('And another', 'turn-2'));
  vi.advanceTimersByTime(silenceMs);
  expect(said).toEqual([]);

  held.heard(completed('And another.', 'turn-2'));
  vi.advanceTimersByTime(silenceMs);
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
  ['a permission ask', permission],
  ['an image', image],
  ['an urgent tell', tell('The Agent’s Turn failed: out of credits', true)],
])('never holds %s', (_name, say) => {
  const { held, said } = holding();

  held.heard(partial('Wait'));
  held.say(say);

  expect(said).toEqual([say]);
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
  vi.advanceTimersByTime(silenceMs);
  expect(said).toEqual([result('News')]);
});

it('holds through an interruption before the first words arrive', () => {
  const { held, said } = holding();

  held.heard({ type: 'speaking', speaking: true });
  held.say(result('News'));
  held.heard({ type: 'speaking', speaking: false, interrupted: true });
  expect(said).toEqual([]);

  held.heard(completed('Wait a moment.'));
  vi.advanceTimersByTime(silenceMs);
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
  vi.advanceTimersByTime(stallMs - 1);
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
  vi.advanceTimersByTime(stallMs - 1);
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
  vi.advanceTimersByTime(silenceMs);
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
