import { Button } from '@repo/kit/primitives/actions/button';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';
import { calloutCardClass } from '../../utils/callout-card';

export interface ScreenShareCalloutProps {
  onStop: () => void;
}

const title = 'Sharing your screen';

/*
 * Shown above the Composer for as long as this Device shares its screen with the Session, so the person always sees it
 * and can stop it. The system's own indicators are not Argo's to draw.
 */
export function ScreenShareCallout({
  onStop,
}: ScreenShareCalloutProps): React.JSX.Element {
  return (
    <View role="status" accessibilityLabel={title} className={calloutCardClass}>
      <Icon name="share-screen" tone="danger" />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text>{title}</Text>
        <Text role="secondary" tone="muted">
          The Agent sees the newest picture when it asks.
        </Text>
      </View>
      <Button label="Stop" variant="text" onPress={onStop} />
    </View>
  );
}
