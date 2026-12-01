import type * as React from 'react';
import { View } from 'react-native';
import { Icon } from '#primitives/content/icon';
import { Text } from '#primitives/content/text';

/*
 * A round dim mark over a poster, saying a press plays it. Light on a dark backing, so it reads over a bright
 * picture without covering it.
 */
export function PlayMark(): React.JSX.Element {
  return (
    <View className="size-9 items-center justify-center rounded-full bg-scrim/50">
      <Icon name="play" size="sm" className="text-ink-on-dark" />
    </View>
  );
}

// Small light words on a dim backing in a poster's corner, such as a video's length.
export function MediaBadge({ text }: { text: string }): React.JSX.Element {
  return (
    <View className="absolute right-1.5 bottom-1.5 rounded-md bg-scrim/65 px-1.5">
      <Text role="badge" className="text-ink-on-dark">
        {text}
      </Text>
    </View>
  );
}
