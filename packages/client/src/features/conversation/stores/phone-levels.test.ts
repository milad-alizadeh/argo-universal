import { describe, expect, it, vi } from 'vitest';
import {
  PhoneLevels,
  phoneBandsOf,
  type LevelsNative,
  type OnLevels,
} from './phone-levels';

// Stands in for the worklet `createSerializable` wraps.
const onLevels: OnLevels = {
  __serializableRef: true,
  __nativeStateSerializableJSRef: () => {},
};

const nativeLevels = (): LevelsNative => ({
  start: vi.fn<LevelsNative['start']>(),
  stop: vi.fn<LevelsNative['stop']>(),
});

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

describe('a peer’s native levels', () => {
  it('reads the peer’s connection until it closes', () => {
    const native = nativeLevels();
    const levels = new PhoneLevels(native, onLevels);

    levels.start(7);
    levels.start(7);
    expect(native.start).toHaveBeenCalledExactlyOnceWith(7, onLevels);

    levels.stop();
    levels.stop();
    expect(native.stop).toHaveBeenCalledTimes(1);
  });

  it('does not start if the peer closed while creating the offer', () => {
    const native = nativeLevels();
    const levels = new PhoneLevels(native, onLevels);

    levels.stop();
    levels.start(7);

    expect(native.start).not.toHaveBeenCalled();
  });

  it('leaves a later peer’s levels running when it never started its own', () => {
    const native = nativeLevels();

    new PhoneLevels(native, onLevels).stop();

    expect(native.stop).not.toHaveBeenCalled();
  });

  it('stays silent on a build without the native module', () => {
    const levels = new PhoneLevels(null, onLevels);

    expect(() => {
      levels.start(7);
      levels.stop();
    }).not.toThrow();
  });
});
