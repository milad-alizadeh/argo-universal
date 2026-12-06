import { Button } from '@repo/kit/primitives/actions/button';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Text } from '@repo/kit/primitives/content/text';
import { useRef, type ComponentRef, type ReactElement } from 'react';
import { TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardInput, useKeyboardHeight } from './simulator-keyboard';
import { ReconnectingStrip } from './simulator-notice-bar';
import { SimulatorStage } from './simulator-stage';
import type { SessionSimulator } from './simulator-types';

const barButton = {
  diameter: 44,
  hitSize: 44,
  material: 'dark-glass',
} as const;

const isLive = ({ status }: SessionSimulator): boolean =>
  status.streaming ?? status.phase?.kind === 'live';

// Who holds the device's input, in words.
export const holderLine = ({ status }: SessionSimulator): string =>
  status.control === 'person' ? 'You’re in control' : 'The Agent is in control';

function Bar({
  simulator,
  onClose,
  onMinimize,
}: {
  simulator: SessionSimulator;
  onClose: () => void;
  onMinimize: () => void;
}): ReactElement {
  const { status } = simulator;
  const open = status.devices.find(({ udid }) => udid === status.selected);

  return (
    <View className="flex-row items-center gap-3 bg-scrim px-4 pb-2">
      <IconButton
        accessibilityLabel="Close"
        icon="close"
        size="sm"
        insetCircle={barButton}
        onPress={onClose}
      />
      <View className="min-w-0 flex-1 items-center">
        <Text role="row" numberOfLines={1}>
          {open?.name ?? 'Simulator'}
        </Text>
        {isLive(simulator) && (
          <Text role="secondary" tone="muted" numberOfLines={1}>
            {holderLine(simulator)}
          </Text>
        )}
      </View>
      <IconButton
        accessibilityLabel="Minimize"
        icon="chevron-down"
        size="sm"
        insetCircle={barButton}
        onPress={onMinimize}
      />
    </View>
  );
}

function Controls({
  simulator,
  onKeyboard,
}: {
  simulator: SessionSimulator;
  onKeyboard: () => void;
}): ReactElement {
  const person = simulator.status.control === 'person';

  return (
    <View className="flex-row items-center gap-3 px-4">
      <View className="flex-1">
        <Button
          label={person ? 'Return control' : 'Take control'}
          icon="hand"
          onPress={person ? simulator.onHandBack : simulator.onTakeControl}
        />
      </View>
      <IconButton
        accessibilityLabel="Keyboard"
        icon="keyboard"
        size="sm"
        insetCircle={barButton}
        onPress={onKeyboard}
      />
    </View>
  );
}

/*
 * The Simulator on a phone, full screen as a remote screen is: a bar with the device and who holds input, the device's picture
 * edge to edge below it, and the control and keyboard buttons floating over its foot. Close hands input back and leaves;
 * minimize leaves it as it is.
 */
export function SimulatorPhoneView({
  simulator,
  onClose,
  onMinimize,
}: {
  simulator: SessionSimulator;
  onClose: () => void;
  onMinimize: () => void;
}): ReactElement {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const keyboardHeight = useKeyboardHeight();
  const { top, bottom } = useSafeAreaInsets();
  const { status } = simulator;
  const open = status.devices.find(({ udid }) => udid === status.selected);

  return (
    <View
      className="absolute inset-0 z-50 bg-scrim"
      style={{ paddingTop: top }}
    >
      <Bar
        simulator={simulator}
        onMinimize={onMinimize}
        onClose={() => {
          if (status.control === 'person') simulator.onHandBack();
          onClose();
        }}
      />
      {status.phase?.kind === 'reconnecting' && (
        <ReconnectingStrip
          deviceName={open?.name ?? 'the device'}
          attempts={status.phase.attempts}
          onRetry={simulator.onReconnect}
        />
      )}
      <View className="min-h-0 flex-1">
        <SimulatorStage simulator={simulator} compact />
      </View>
      {isLive(simulator) && (
        <View
          className="absolute inset-x-0"
          style={{ bottom: Math.max(bottom, keyboardHeight) + 12 }}
        >
          <Controls
            simulator={simulator}
            onKeyboard={() => input.current?.focus()}
          />
        </View>
      )}
      <KeyboardInput input={input} onType={simulator.onType} />
    </View>
  );
}
