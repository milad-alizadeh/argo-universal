import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { VoiceGlow } from '@repo/kit/primitives/status/voice-glow';
import type * as React from 'react';
import { useCallback, useRef, useState } from 'react';
import {
  Dimensions,
  Platform,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { conversationPartOff } from '../conversation-isolate';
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
  if (conversationPartOff('glow')) return <View pointerEvents="none" />;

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

interface ScreenReach {
  bottom: number;
  left: number;
  right: number;
}

const noReach: ScreenReach = { bottom: 0, left: 0, right: 0 };

const sameReach = (a: ScreenReach, b: ScreenReach): boolean =>
  a.bottom === b.bottom && a.left === b.left && a.right === b.right;

interface ScreenReachMeasure {
  reach: ScreenReach;
  attach: (view: ViewInstance | null) => void;
  measure: () => void;
}

interface WindowBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function reachOf(box: WindowBox): ScreenReach {
  const screen = Dimensions.get('screen');

  return {
    bottom: Math.max(0, screen.height - box.y - box.height),
    left: Math.max(0, box.x),
    right: Math.max(0, screen.width - box.x - box.width),
  };
}

function useScreenReach(): ScreenReachMeasure {
  const stage = useRef<ViewInstance | null>(null);
  const [reach, setReach] = useState(noReach);

  const measure = useCallback(() => {
    stage.current?.measureInWindow((...[x, y, width, height]) => {
      const next = reachOf({ x, y, width, height });

      setReach((previous) => (sameReach(previous, next) ? previous : next));
    });
  }, []);

  const attach = useCallback((view: ViewInstance | null) => {
    stage.current = view;
  }, []);

  return { reach, attach, measure };
}

export function PhoneSessionGlow({
  conversation,
  cover,
  keyboardInset,
}: SessionGlowProps & {
  keyboardInset?: number;
}): React.JSX.Element {
  const glowOff = conversationPartOff('glow');
  const clearance = useKeyboardClearance(keyboardInset);
  const { reach, attach, measure } = useScreenReach();
  const { bottom: safeBottom } = useSafeAreaInsets();

  const placement = useAnimatedStyle<ViewStyle>(() => ({
    // iOS stays below the keyboard. Android follows the resized stage above it.
    bottom: ios
      ? -Math.max(reach.bottom, clearance.get() + (keyboardInset ?? 0))
      : -Math.min(reach.bottom, safeBottom),
  }));

  if (glowOff) return <View pointerEvents="none" />;

  return (
    <>
      <View
        ref={attach}
        collapsable={false}
        onLayout={measure}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { left: -reach.left, right: -reach.right },
          placement,
        ]}
      >
        <VoiceGlow active={conversation !== undefined} bottomCover={cover} />
      </Animated.View>
    </>
  );
}

const ios = Platform.OS === 'ios';
