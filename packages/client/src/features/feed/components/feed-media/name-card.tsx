import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';

// A thumbnail with no picture yet, or none it could load: the name stands in its place, along its bottom edge.
export function NameCard({ name }: { name: string }): React.JSX.Element {
  return (
    <View className="absolute inset-x-2 bottom-1.5">
      <Text role="badge" tone="muted" numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}
