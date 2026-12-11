import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import type { ReactElement } from 'react';
import { View } from 'react-native';

const barClass = 'flex-row items-center gap-2 px-3 py-2';

export function MetroRunNote({
  status,
  onStart,
  onOpenTerminal,
}: {
  status: 'stopped' | 'crashed';
  onStart: () => void;
  onOpenTerminal: () => void;
}): ReactElement {
  return (
    <View className="mx-3 mb-3 flex-row items-center justify-between gap-2 rounded-control border border-border bg-card px-2 py-1">
      <Text role="secondary" tone="muted">
        {status === 'stopped' ? 'Metro stopped' : 'Metro crashed'}
      </Text>
      <Button
        label={status === 'stopped' ? 'Start Run' : 'Open Terminal'}
        variant="text"
        size="xs"
        onPress={status === 'stopped' ? onStart : onOpenTerminal}
      />
    </View>
  );
}

// The link dropped. The Run and the device keep going, and the last frame stays under this strip; Retry shows once it takes long.
export function ReconnectingStrip({
  deviceName,
  attempts,
  onRetry,
}: {
  deviceName: string;
  attempts: number;
  onRetry: () => void;
}): ReactElement {
  const longWait = attempts >= retryAfterAttempts;

  return (
    <View className={`${barClass} bg-tone-warning-100`}>
      <StatusDot tone="warning" size="sm" pulse />
      <View className="min-w-0 flex-1">
        <Text role="secondary" tone="warning">
          {longWait
            ? `Still can't reach ${deviceName}. Your Run is fine.`
            : `Connection lost. Reconnecting to ${deviceName}. Nothing was stopped.`}
        </Text>
      </View>
      {longWait && (
        <Button
          label="Retry"
          icon="retry"
          variant="text"
          size="xs"
          onPress={onRetry}
        />
      )}
    </View>
  );
}

// After this many tries the strip says so and offers Retry.
const retryAfterAttempts = 3;
