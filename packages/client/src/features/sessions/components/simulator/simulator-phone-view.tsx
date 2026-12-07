import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import { Button } from '@repo/kit/primitives/actions/button';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { useEffect, useRef, type ComponentRef, type ReactElement } from 'react';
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

const floatingGap = 12;

// The room the floating row takes at the screen's foot: a gap either side of its buttons, above the home indicator and the keyboard.
const controlsRoom = (bottom: number, lift: number): number =>
  Math.max(bottom, lift) + floatingGap * 2 + barButton.diameter;

// The buttons over the picture's foot, above the home indicator and the keyboard.
function Floating({
  simulator,
  lift,
  onKeyboard,
}: {
  simulator: SessionSimulator;
  lift: number;
  onKeyboard: () => void;
}): ReactElement {
  const { bottom } = useSafeAreaInsets();

  return (
    <View
      className="absolute inset-x-0"
      style={{ bottom: Math.max(bottom, lift) + floatingGap }}
    >
      <Controls simulator={simulator} onKeyboard={onKeyboard} />
    </View>
  );
}

// The black room the picture is fitted in, ending above the floating row while there is one.
function PictureRoom({
  simulator,
  lift,
}: {
  simulator: SessionSimulator;
  lift: number;
}): ReactElement {
  const { bottom } = useSafeAreaInsets();

  return (
    <View
      className="min-h-0 flex-1 bg-scrim"
      style={{
        paddingBottom: isLive(simulator) ? controlsRoom(bottom, lift) : bottom,
      }}
    >
      <SimulatorStage simulator={simulator} compact />
    </View>
  );
}

/*
 * The Simulator on a phone, full screen as a remote screen is, inside the pushed screen whose native header names the
 * device and leads Back. The header floats over the page's own background; below it the device's picture is fitted on
 * black, clear of the control and keyboard buttons that float at the foot.
 */
export function SimulatorPhoneView({
  simulator,
}: {
  simulator: SessionSimulator;
}): ReactElement {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const keyboardHeight = useKeyboardHeight();
  const headerHeight = useFloatingHeaderHeight();
  const { status } = simulator;
  const open = status.devices.find(({ udid }) => udid === status.selected);
  const { onOpen } = simulator;

  const empty =
    status.available && status.phase === null && status.selected === null;

  // Showing the Simulator with nothing open opens the device the Server picks.
  useEffect(() => {
    if (empty) onOpen();
  }, [empty, onOpen]);

  return (
    <View className="flex-1" style={{ paddingTop: headerHeight }}>
      {status.phase?.kind === 'reconnecting' && (
        <ReconnectingStrip
          deviceName={open?.name ?? 'the device'}
          attempts={status.phase.attempts}
          onRetry={simulator.onReconnect}
        />
      )}
      <PictureRoom simulator={simulator} lift={keyboardHeight} />
      {isLive(simulator) && (
        <Floating
          simulator={simulator}
          lift={keyboardHeight}
          onKeyboard={() => input.current?.focus()}
        />
      )}
      <KeyboardInput input={input} onType={simulator.onType} />
    </View>
  );
}
