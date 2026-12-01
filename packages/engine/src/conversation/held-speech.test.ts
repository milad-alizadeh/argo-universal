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

const completed = (
  text: string,
  id = 'turn-1',
): ConversationProviderEvent => ({
  type: 'person.turn.completed',
  id,
  text,
});

function holding(): { held: HeldSpeech; said: VoiceSay[] } {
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

it('never holds a reply, a permission ask, an image or an urgent tell', () => {
  const { held, said } = holding();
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

  held.heard(partial('Wait'));
  held.say(reply);
  held.say(permission);
  held.say(image);
  held.say(tell('The Agent’s Turn failed: out of credits', true));

  expect(said).toEqual([
    reply,
    permission,
    image,
    tell('The Agent’s Turn failed: out of credits', true),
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

it('ignores what the voice says', () => {
  const { held, said } = holding();

  held.heard({ type: 'voice.transcript', id: 'v1', text: 'Sure', final: false });
  held.say(result('News'));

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
