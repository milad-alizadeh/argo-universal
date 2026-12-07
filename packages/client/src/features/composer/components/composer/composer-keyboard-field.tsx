import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { cn } from '@repo/kit/utils';
import { useState, type JSX, type ReactNode } from 'react';
import {
  Platform,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated from 'react-native-reanimated';

interface ComposerKeyboardFieldProps {
  rowHeight: number;
  // False while a call is open here: the field then holds its resting row whatever the keyboard does.
  expandsWithKeyboard: boolean;
  leading: ReactNode;
  trailing: ReactNode;
  children: ReactNode;
  onFieldLayout?: (event: LayoutChangeEvent) => void;
}

const inputInset = 14;

// iOS sets a line's text low in its line box, so its field sits 2 points higher to centre the text on the controls.
const textInset = Platform.OS === 'ios' ? 'pt-1.5 pb-2.5' : 'py-2';

// The editor stays mounted. Its side insets make space for the controls at rest, and keyboard progress opens a row below it.
export function ComposerKeyboardField(
  props: ComposerKeyboardFieldProps,
): JSX.Element {
  const [leading, setLeading] = useState(0);
  const [trailing, setTrailing] = useState(0);
  const { progress } = useReanimatedKeyboardAnimation();
  const { rowHeight } = props;

  const layout = useAnimatedStyle<ViewStyle>(() => {
    const expanded = props.expandsWithKeyboard
      ? Math.min(1, Math.max(0, progress.get()))
      : 0;

    const rest = 1 - expanded;

    return {
      paddingStart: leading * rest + inputInset * expanded,
      paddingEnd: trailing * rest + inputInset * expanded,
      paddingBottom: rowHeight * expanded,
    };
  }, [leading, trailing, rowHeight, progress, props.expandsWithKeyboard]);

  return (
    <Animated.View
      testID="conversation-message-field"
      className="relative min-w-0"
      style={layout}
    >
      <View
        className={cn('min-w-0 justify-center', textInset)}
        style={{ minHeight: rowHeight }}
        onLayout={props.onFieldLayout}
      >
        {props.children}
      </View>
      <View
        pointerEvents="box-none"
        className="absolute bottom-0 left-0 right-0 flex-row items-center justify-between px-0.5"
        style={{ minHeight: rowHeight }}
      >
        <View onLayout={(event) => setLeading(event.nativeEvent.layout.width)}>
          {props.leading}
        </View>
        <View
          className="min-w-0 shrink flex-row items-center"
          onLayout={(event) => setTrailing(event.nativeEvent.layout.width)}
        >
          {props.trailing}
        </View>
      </View>
    </Animated.View>
  );
}
