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

// The distance from the stage to each physical screen edge it does not reach.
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

// Measures the stage in the window, so the glow can run past its bounds to the screen's own edges.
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

/*
 * A phone's Conversation glow, drawn above the Feed's native surface from the physical screen edges: under the home
 * indicator and the safe area, and past any inset the stage keeps, so the light has no edge where it meets the
 * screen. On iOS it stays at the screen edge while the keyboard opens; on Android it rides above the keyboard.
 */
export function PhoneSessionGlow({
  conversation,
  cover,
  keyboardInset,
}: SessionGlowProps & {
  keyboardInset?: number;
}): React.JSX.Element {
  const clearance = useKeyboardClearance(keyboardInset);
  const { reach, attach, measure } = useScreenReach();
  const { bottom: safeBottom } = useSafeAreaInsets();
  // Past the stage only as far as the home indicator, so an open keyboard's padding is not counted twice.
  const bottom = keyboardInset ?? Math.min(reach.bottom, safeBottom);

  const placement = useAnimatedStyle<ViewStyle>(
    () => ({ transform: [{ translateY: ios ? clearance.get() : 0 }] }),
    [clearance],
  );

  return (
    <>
      <View
        ref={attach}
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
        <VoiceGlow
          active={conversation !== undefined}
          bottomCover={cover}
          bottomExtension={bottom}
        />
      </Animated.View>
    </>
  );
}

const ios = Platform.OS === 'ios';
