import type * as React from 'react';
import { View } from 'react-native';
import { Icon } from '#primitives/content/icon';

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
