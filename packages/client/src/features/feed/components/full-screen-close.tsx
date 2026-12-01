import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import type * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The close button sits this far below the safe area's top edge.
const closeButtonGap = 8;

// The large glass button's height, as SwiftUI and Material draw it.
const closeButtonSize = 46;

/*
 * How far down the screen the close button reaches, with a gap under it. A native video view takes every touch over
 * it, the close button's included, so a player starts below this.
 */
export function useCloseBandHeight(): number {
  return useSafeAreaInsets().top + closeButtonGap * 2 + closeButtonSize;
}

// The close button of a phone's full-screen image or video, at the top right over the black.
export function FullScreenClose(props: {
  onPress: () => void;
}): React.JSX.Element {
  const insets = useSafeAreaInsets();

  return (
    <View
      className="absolute right-4"
      style={{ top: insets.top + closeButtonGap }}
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
