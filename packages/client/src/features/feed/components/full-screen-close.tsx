import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import type * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The close button sits this far below the safe area's top edge.
const closeButtonGap = 8;

// The large glass button's height, as SwiftUI and Material draw it.
const closeButtonSize = 46;

// Keep Close to the left of AVKit's trailing audio control.
const videoRightGap = 60;

/*
 * How far down the screen the close button reaches, with a gap under it.
 * The Android video surface starts below this band.
 */
export function useCloseBandHeight(): number {
  return useSafeAreaInsets().top + closeButtonGap * 2 + closeButtonSize;
}

// The close button of a phone's full-screen image or video, at the top right over the black.
export function FullScreenClose(props: {
  besideVideoControls?: boolean;
  onPress: () => void;
}): React.JSX.Element {
  const insets = useSafeAreaInsets();

  return (
    <View
      className="absolute right-4 z-10"
      style={{
        top: insets.top + closeButtonGap,
        right: props.besideVideoControls
          ? insets.right + videoRightGap
          : undefined,
      }}
    >
      <IconButton
        icon="close"
        variant="secondary"
        size="lg"
        accessibilityLabel="Close"
        onPress={props.onPress}
      />
    </View>
  );
}
