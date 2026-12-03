import { describe, expect, it } from 'vitest';
import { edgeLookOf } from './edge-status';

const call = {
  state: 'listening',
  trouble: null,
  microphoneMuted: false,
} as const;

describe('what the Composer edge shows of a call', () => {
  it('says each state in its own word, with the timer once the call is up', () => {
    expect(edgeLookOf(call)).toMatchObject({
      label: 'Listening',
      timer: true,
    });
    expect(edgeLookOf({ ...call, state: 'talking' })).toMatchObject({
      label: 'Talking',
    });
    expect(edgeLookOf({ ...call, state: 'thinking' })).toMatchObject({
      label: 'Thinking',
    });
    expect(edgeLookOf({ ...call, state: 'none' })).toMatchObject({
      label: 'Connecting…',
      timer: false,
    });
  });

  it('puts a muted microphone before what the call is doing, and trouble before both', () => {
    expect(
      edgeLookOf({ ...call, state: 'talking', microphoneMuted: true }),
    ).toMatchObject({ label: 'Mic off', tone: 'danger' });
    expect(
      edgeLookOf({ ...call, microphoneMuted: true, trouble: 'reconnecting' }),
    ).toMatchObject({
      label: 'Reconnecting…',
      timer: true,
    });
    expect(
      edgeLookOf({ ...call, trouble: 'microphone-blocked' }),
    ).toMatchObject({ label: 'Mic blocked', tone: 'danger' });
  });
});
