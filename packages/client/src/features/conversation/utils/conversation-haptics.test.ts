import { describe, expect, it, vi } from 'vitest';
import {
  conversationHapticPlayer,
  type ConversationHapticEngine,
  type ConversationMoment,
} from './conversation-haptics';

// Records each haptic as `kind:value`, or fails each one as a phone that cannot play it does.
function recordingEngine(
  play: () => Promise<void> = () => Promise.resolve(),
): ConversationHapticEngine & { played: string[] } {
  const played: string[] = [];

  return {
    played,
    impact: (style) => {
      played.push(`impact:${style}`);

      return play();
    },
    notification: (type) => {
      played.push(`notification:${type}`);

      return play();
    },
    android: (type) => {
      played.push(`android:${type}`);

      return play();
    },
  };
}

const playedFor = (os: string, moment: ConversationMoment): string[] => {
  const engine = recordingEngine();
  conversationHapticPlayer(engine, os)(moment);

  return engine.played;
};

describe('call haptics on an iPhone', () => {
  it.each<[ConversationMoment, string]>([
    ['start', 'impact:light'],
    ['connected', 'notification:success'],
    ['mute', 'impact:rigid'],
    ['unmute', 'impact:soft'],
    ['end', 'impact:medium'],
    ['failed', 'notification:error'],
  ])('plays %s as %s', (moment, haptic) => {
    expect(playedFor('ios', moment)).toEqual([haptic]);
  });
});

describe('call haptics on an Android phone', () => {
  it.each<[ConversationMoment, string]>([
    ['start', 'android:virtual-key'],
    ['connected', 'android:confirm'],
    ['mute', 'android:toggle-off'],
    ['unmute', 'android:toggle-on'],
    ['end', 'android:confirm'],
    ['failed', 'android:reject'],
  ])('plays %s as %s through the haptics engine', (moment, haptic) => {
    expect(playedFor('android', moment)).toEqual([haptic]);
  });
});

describe('without phone haptics', () => {
  it.each(['web', 'macos', 'windows'])('plays nothing on %s', (os) => {
    expect(playedFor(os, 'connected')).toEqual([]);
  });

  it('plays nothing when the App has no haptics module', () => {
    expect(() => conversationHapticPlayer(null, 'ios')('mute')).not.toThrow();
  });

  it('lets the call carry on when the phone cannot play a haptic', async () => {
    const unavailable = Promise.withResolvers<void>();
    const engine = recordingEngine(() => unavailable.promise);
    const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => conversationHapticPlayer(engine, 'ios')('end')).not.toThrow();
    unavailable.reject(new Error('Haptics is not available'));
    await unavailable.promise.catch(() => {});

    expect(engine.played).toEqual(['impact:medium']);
    expect(reported).not.toHaveBeenCalled();
    reported.mockRestore();
  });
});
