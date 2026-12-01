import { describe, expect, it } from 'vitest';
import { phoneBandsOf } from './phone-levels';

describe('the bands a phone reads', () => {
  it('lifts each stats level into one band per voice', () => {
    expect(phoneBandsOf({ input: 0.25, output: 0.0625 }, false)).toEqual({
      user: [0.75],
      agent: [0.375],
    });
  });

  it('never passes the top of the band', () => {
    expect(phoneBandsOf({ input: 1, output: 0.81 }, false)).toEqual({
      user: [1],
      agent: [1],
    });
  });

  it('keeps a muted microphone silent while the voice plays on', () => {
    expect(phoneBandsOf({ input: 0.25, output: 0.0625 }, true)).toEqual({
      user: [0],
      agent: [0.375],
    });
  });
});
