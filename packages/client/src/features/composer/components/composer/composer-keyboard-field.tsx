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

// The field's animated layout, and where the controls beside it report their widths.
interface FieldInsets {
  layout: ReturnType<typeof useAnimatedStyle<ViewStyle>>;
  setLeadingWidth: (width: number) => void;
  setTrailingWidth: (width: number) => void;
}

// Side insets that make space for the controls at rest, and a row below the editor that keyboard progress opens.
function useFieldInsets(
  rowHeight: number,
  expandsWithKeyboard: boolean,
): FieldInsets {
  const [leadingWidth, setLeadingWidth] = useState(0);
  const [trailingWidth, setTrailingWidth] = useState(0);
  const { progress } = useReanimatedKeyboardAnimation();

  const layout = useAnimatedStyle<ViewStyle>(() => {
    const expanded = expandsWithKeyboard
      ? Math.min(1, Math.max(0, progress.get()))
      : 0;

    const rest = 1 - expanded;

    return {
      paddingStart: leadingWidth * rest + inputInset * expanded,
      paddingEnd: trailingWidth * rest + inputInset * expanded,
      paddingBottom: rowHeight * expanded,
    };
  }, [leadingWidth, trailingWidth, rowHeight, progress, expandsWithKeyboard]);

  return { layout, setLeadingWidth, setTrailingWidth };
}

// The editor stays mounted while the controls sit beside it at rest and drop to their own row with the keyboard.
export function ComposerKeyboardField({
  rowHeight,
  expandsWithKeyboard,
  leading,
  trailing,
  children,
  onFieldLayout,
}: ComposerKeyboardFieldProps): JSX.Element {
  const { layout, setLeadingWidth, setTrailingWidth } = useFieldInsets(
    rowHeight,
    expandsWithKeyboard,
  );

  return (
    <Animated.View
      testID="conversation-message-field"
      className="relative min-w-0"
      style={layout}
    >
      <View
        className={cn('min-w-0 justify-center', textInset)}
        style={{ minHeight: rowHeight }}
        onLayout={onFieldLayout}
      >
        {children}
      </View>
      <View
        pointerEvents="box-none"
        className="absolute bottom-0 left-0 right-0 flex-row items-center justify-between px-0.5"
        style={{ minHeight: rowHeight }}
      >
        <View
          onLayout={(event) => setLeadingWidth(event.nativeEvent.layout.width)}
        >
          {leading}
        </View>
        <View
          className="min-w-0 shrink flex-row items-center"
          onLayout={(event) => setTrailingWidth(event.nativeEvent.layout.width)}
        >
          {trailing}
        </View>
      </View>
    </Animated.View>
  );
}
