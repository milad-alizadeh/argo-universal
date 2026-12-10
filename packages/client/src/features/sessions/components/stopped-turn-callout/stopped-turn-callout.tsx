import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';
import { calloutCardClass } from '#features/composer';

export type StoppedTurnTone = 'danger' | 'warning' | 'neutral';

export interface StoppedTurnCalloutProps {
  // Short heading for how the Turn stopped.
  title?: string;
  // Tone of the heading; danger marks errors, warning marks limits, neutral marks stops.
  tone?: StoppedTurnTone;
  // Why the Turn stopped, in the Server's or the Agent's words.
  reason?: string;
  onRetry: () => void;
}

const defaultTitle = 'The Agent stopped early';

const defaultTone: StoppedTurnTone = 'danger';

function StoppedTurnText({
  title,
  tone,
  reason,
}: {
  title: string;
  tone: StoppedTurnTone;
  reason?: string;
}): React.JSX.Element {
  return (
    <View className="min-w-0 flex-1 gap-0.5">
      <Text tone={tone}>{title}</Text>
      {reason && (
        <Text role="secondary" tone="muted">
          {reason}
        </Text>
      )}
    </View>
  );
}

/*
 * A Turn that stopped early or was interrupted. Retry sends its prompt again; nothing else ever resends one.
 * A card of its own above a phone's Composer, leaving it to type in; a wide window's tray is already the surface.
 */
export function StoppedTurnCallout({
  title = defaultTitle,
  tone = defaultTone,
  reason,
  onRetry,
}: StoppedTurnCalloutProps): React.JSX.Element {
  return (
    <View
      role={tone === 'danger' ? 'alert' : 'status'}
      accessibilityLabel={title}
      className={calloutCardClass}
    >
      <StoppedTurnText title={title} tone={tone} reason={reason} />
      <Button label="Retry" variant="text" onPress={onRetry} />
    </View>
  );
}
