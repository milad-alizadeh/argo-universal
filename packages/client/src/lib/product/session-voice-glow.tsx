import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { VoiceGlow } from '@repo/kit/primitives/status/voice-glow';
import type * as React from 'react';
import { Dimensions, Platform, StyleSheet, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InFrameBackdrop } from './frame-backdrop';
import { useKeyboardClearance } from './screen/screen';
import type { SessionLayoutProps } from './session-layout';

type SessionGlowProps = Pick<SessionLayoutProps, 'conversation'> & {
  cover: number;
};

export function SessionGlow({
  conversation,
  cover,
}: SessionGlowProps): React.JSX.Element {
  return (
    <InFrameBackdrop
      conversation={{
        active: conversation !== undefined,
        level: conversation?.level,
      }}
    >
      {Platform.OS !== 'web' && (
        <VoiceGlow active={conversation !== undefined} bottomCover={cover} />
      )}
    </InFrameBackdrop>
  );
}

// Draw above the Feed's native surface. Counter the keyboard padding so the glow stays at the screen edge.
export function IosSessionGlow({
  conversation,
  cover,
  stageBottom,
  keyboardInset,
}: SessionGlowProps & {
  stageBottom?: number;
  keyboardInset?: number;
}): React.JSX.Element {
  const clearance = useKeyboardClearance(keyboardInset);

  const bottomExtension = useBottomExtension(keyboardInset, stageBottom);

  const placement = useAnimatedStyle<ViewStyle>(() => ({
    transform: [{ translateY: clearance.get() }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, placement]}
    >
      <VoiceGlow
        active={conversation !== undefined}
        bottomCover={cover}
        bottomExtension={bottomExtension}
      />
    </Animated.View>
  );
}

function useBottomExtension(
  keyboardInset?: number,
  stageBottom?: number,
): number {
  const { bottom } = useSafeAreaInsets();

  if (keyboardInset !== undefined) return keyboardInset;

  return stageBottom === undefined
    ? 0
    : Math.min(
        bottom,
        Math.max(0, Dimensions.get('screen').height - stageBottom),
      );
}
