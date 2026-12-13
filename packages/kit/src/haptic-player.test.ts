import { describe, expect, it, vi } from 'vitest';
import { recordingHapticEngine } from '../mocks/recording-haptic-engine';
import { type Haptic, hapticPlayer } from './haptic-player';

const press: Haptic = { ios: { impact: 'light' }, android: 'virtual-key' };

const outcome: Haptic = {
  ios: { notification: 'success' },
  android: 'confirm',
};

const playedFor = (os: string, haptic: Haptic): string[] => {
  const engine = recordingHapticEngine();
  hapticPlayer(engine, os)(haptic);

  return engine.played;
};

describe('haptic player', () => {
  it('plays an impact or a notification on an iPhone', () => {
    expect(playedFor('ios', press)).toEqual(['impact:light']);
    expect(playedFor('ios', outcome)).toEqual(['notification:success']);
  });

  it("plays Android's own haptic on an Android phone", () => {
    expect(playedFor('android', press)).toEqual(['android:virtual-key']);
    expect(playedFor('android', outcome)).toEqual(['android:confirm']);
  });

  it.each(['web', 'macos', 'windows'])('plays nothing on %s', (os) => {
    expect(playedFor(os, press)).toEqual([]);
  });

  it('plays nothing when the App has no haptics module', () => {
    expect(() => hapticPlayer(null, 'ios')(press)).not.toThrow();
  });

  it('carries on when the phone cannot play a haptic', async () => {
    const unavailable = Promise.withResolvers<void>();
    const engine = recordingHapticEngine(() => unavailable.promise);
    const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => hapticPlayer(engine, 'ios')(press)).not.toThrow();
    unavailable.reject(new Error('Haptics is not available'));
    await unavailable.promise.catch(() => {});

    expect(engine.played).toEqual(['impact:light']);
    expect(reported).not.toHaveBeenCalled();
    reported.mockRestore();
  });
});
