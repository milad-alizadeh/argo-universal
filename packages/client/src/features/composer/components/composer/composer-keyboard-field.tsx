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
import { ComposerDraftScroll } from './composer-draft-scroll';

interface ComposerKeyboardFieldProps {
  rowHeight: number;
  // False while a call is open here: the field then holds its resting row whatever the keyboard does.
  expandsWithKeyboard: boolean;
  leading: ReactNode;
  trailing: ReactNode;
  // Scrolls with the editor, above it: the draft's attachments.
  attachments: ReactNode;
  // The scroll follows the caret, as it does when attachments share it with the editor.
  followsCaret: boolean;
  children: ReactNode;
  onFieldLayout?: (event: LayoutChangeEvent) => void;
}

const inputInset = 14;

// iOS sets a line's text low in its line box, so its field sits 2 points higher to centre the text on the controls.
const textInset = Platform.OS === 'ios' ? 'pt-1.5 pb-2.5' : 'py-2';

type AnimatedLayout = ReturnType<typeof useAnimatedStyle<ViewStyle>>;

// The field's animated layout, and where the controls beside it report their widths.
interface FieldInsets {
  // The editor's side insets, inside the scroll.
  sides: AnimatedLayout;
  // The controls' row below the scroll, outside it, so a long draft never scrolls them away.
  row: AnimatedLayout;
  setLeadingWidth: (width: number) => void;
  setTrailingWidth: (width: number) => void;
}

// How far the keyboard has opened the controls' row: 0 at rest, 1 open.
function expansion(progress: number, expandsWithKeyboard: boolean): number {
  'worklet';

  return expandsWithKeyboard ? Math.min(1, Math.max(0, progress)) : 0;
}

// Side insets that make space for the controls at rest, and a row below the editor that keyboard progress opens.
function useFieldInsets(
  rowHeight: number,
  expandsWithKeyboard: boolean,
): FieldInsets {
  const [leadingWidth, setLeadingWidth] = useState(0);
  const [trailingWidth, setTrailingWidth] = useState(0);
  const { progress } = useReanimatedKeyboardAnimation();

  const sides = useAnimatedStyle<ViewStyle>(() => {
    const expanded = expansion(progress.get(), expandsWithKeyboard);

    const rest = 1 - expanded;

    return {
      paddingStart: leadingWidth * rest + inputInset * expanded,
      paddingEnd: trailingWidth * rest + inputInset * expanded,
    };
  }, [leadingWidth, trailingWidth, progress, expandsWithKeyboard]);

  const row = useAnimatedStyle<ViewStyle>(() => {
    const expanded = expansion(progress.get(), expandsWithKeyboard);

    return { paddingBottom: rowHeight * expanded };
  }, [rowHeight, progress, expandsWithKeyboard]);

  return { sides, row, setLeadingWidth, setTrailingWidth };
}

/*
 * The editor stays mounted while the controls sit beside it at rest and drop to their own row
 * with the keyboard. Only the attachments and the editor scroll; the controls stay put.
 */
export function ComposerKeyboardField({
  rowHeight,
  expandsWithKeyboard,
  leading,
  trailing,
  attachments,
  followsCaret,
  children,
  onFieldLayout,
}: ComposerKeyboardFieldProps): JSX.Element {
  const { sides, row, setLeadingWidth, setTrailingWidth } = useFieldInsets(
    rowHeight,
    expandsWithKeyboard,
  );

  return (
    <Animated.View
      testID="conversation-message-field"
      className="relative min-h-0 min-w-0 shrink"
      style={row}
    >
      <ComposerDraftScroll followsCaret={followsCaret}>
        {attachments}
        <Animated.View className="min-w-0" style={sides}>
          <View
            className={cn('min-w-0 justify-center', textInset)}
            style={{ minHeight: rowHeight }}
            onLayout={onFieldLayout}
          >
            {children}
          </View>
        </Animated.View>
      </ComposerDraftScroll>
      <ControlsRow
        {...{ rowHeight, leading, trailing, setLeadingWidth, setTrailingWidth }}
      />
    </Animated.View>
  );
}

type ControlsRowProps = Pick<
  ComposerKeyboardFieldProps,
  'rowHeight' | 'leading' | 'trailing'
> &
  Pick<FieldInsets, 'setLeadingWidth' | 'setTrailingWidth'>;

// The controls at the field's foot, which report their widths for the editor's side insets.
function ControlsRow(props: ControlsRowProps): JSX.Element {
  return (
    <View
      pointerEvents="box-none"
      className="absolute bottom-0 left-0 right-0 flex-row items-center justify-between px-0.5"
      style={{ minHeight: props.rowHeight }}
    >
      <View
        onLayout={(event) =>
          props.setLeadingWidth(event.nativeEvent.layout.width)
        }
      >
        {props.leading}
      </View>
      <View
        className="min-w-0 shrink flex-row items-center"
        onLayout={(event) =>
          props.setTrailingWidth(event.nativeEvent.layout.width)
        }
      >
        {props.trailing}
      </View>
    </View>
  );
}
