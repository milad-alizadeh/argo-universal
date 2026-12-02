import type { SimulatorControl } from '@repo/contracts';
import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import type { ReactElement } from 'react';
import { View } from 'react-native';

const barClass = 'flex-row items-center gap-2 px-3 py-2';

// A flat bar names who holds input in words and carries the one explicit action: Take control, or Hand back.
export function TakeoverBar({
  control,
  compact,
  onTakeControl,
  onHandBack,
}: {
  control: SimulatorControl;
  compact?: boolean;
  onTakeControl: () => void;
  onHandBack: () => void;
}): ReactElement {
  const person = control === 'person';

  return (
    <View
      className={`${barClass} ${person ? 'bg-tone-success-100' : 'bg-tone-info-100'}`}
    >
      <StatusDot tone={person ? 'success' : 'info'} size="sm" />
      <View className="min-w-0 flex-1">
        <Text
          role="secondary"
          tone={person ? 'success' : 'info'}
          numberOfLines={1}
        >
          {person ? 'You are in control' : 'Agent is driving'}
        </Text>
      </View>
      {person ? (
        <Button
          label={compact ? 'Hand back' : 'Hand back to Agent'}
          variant="text"
          size="xs"
          onPress={onHandBack}
        />
      ) : (
        <Button
          label="Take control"
          icon="hand"
          variant="text"
          size="xs"
          onPress={onTakeControl}
        />
      )}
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
