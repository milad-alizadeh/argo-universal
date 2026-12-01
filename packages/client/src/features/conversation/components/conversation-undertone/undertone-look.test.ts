import { describe, expect, it } from 'vitest';
import { inTrouble, undertoneLookOf } from './undertone-look';

const call = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

describe('undertoneLookOf', () => {
  it("lights the person's end in speech orange and follows their voice", () => {
    expect(undertoneLookOf(call)).toEqual({
      light: { tone: 'speech', place: 'end' },
      voice: 'user',
      label: 'Listening',
    });
  });

  it("lights the other end in info blue and follows the Agent's voice", () => {
    expect(undertoneLookOf({ ...call, state: 'talking' })).toEqual({
      light: { tone: 'info', place: 'start' },
      voice: 'agent',
      label: 'Talking',
    });
  });

  it('breathes in the middle while the Agent thinks, following no voice', () => {
    expect(undertoneLookOf({ ...call, state: 'thinking' })).toEqual({
      light: { tone: 'info', place: 'centre', breathes: true },
      label: 'Thinking',
    });
  });

  it('keeps the trace and follows nothing while the microphone is muted', () => {
    expect(undertoneLookOf({ ...call, microphoneMuted: true })).toEqual({
      light: { tone: 'speech', place: 'end' },
      label: 'Mic off',
    });
  });

  it('rests while the call connects', () => {
    expect(undertoneLookOf({ ...call, state: 'none' })).toEqual({});
  });

  it.each(['reconnecting', 'microphone-blocked'] as const)(
    'rests while the call is in trouble (%s), which keeps the band',
    (trouble) => {
      expect(undertoneLookOf({ ...call, trouble })).toEqual({});
      expect(inTrouble({ ...call, trouble })).toBe(true);
    },
  );
});
