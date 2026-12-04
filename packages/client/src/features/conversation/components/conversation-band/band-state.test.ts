import { describe, expect, it } from 'vitest';
import { bandStateOf } from './band-state';

const call = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

describe('what the row waveform shows of a Conversation', () => {
  it('draws each state with its own motion', () => {
    expect(bandStateOf(call)).toBe('listening');
    expect(bandStateOf({ ...call, state: 'talking' })).toBe('talking');
    expect(bandStateOf({ ...call, state: 'thinking' })).toBe('thinking');
    expect(bandStateOf({ ...call, state: 'none' })).toBe('connecting');
  });

  it('puts a muted microphone before what the call is doing, and trouble before both', () => {
    expect(
      bandStateOf({ ...call, state: 'talking', microphoneMuted: true }),
    ).toBe('muted');
    expect(
      bandStateOf({ ...call, microphoneMuted: true, trouble: 'reconnecting' }),
    ).toBe('reconnecting');
    expect(bandStateOf({ ...call, trouble: 'microphone-blocked' })).toBe(
      'blocked',
    );
  });
});
