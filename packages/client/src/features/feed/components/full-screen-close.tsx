import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import type * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The close button sits this far below the safe area's top edge.
const closeButtonGap = 8;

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
