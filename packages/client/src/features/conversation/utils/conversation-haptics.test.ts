import { hapticPlayer } from '@repo/kit/haptics';
import { recordingHapticEngine } from '@repo/kit/mocks/recording-haptic-engine';
import { describe, expect, it } from 'vitest';
import {
  type ConversationMoment,
  conversationHaptics,
} from './conversation-haptics';

const playedFor = (os: string, moment: ConversationMoment): string[] => {
  const engine = recordingHapticEngine();
  hapticPlayer(engine, os)(conversationHaptics[moment]);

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
