import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import { Button } from '@repo/kit/primitives/actions/button';
import {
  useEffect,
  useRef,
  type ComponentRef,
  type ReactElement,
  type RefObject,
} from 'react';
import { TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardInput, useKeyboardHeight } from './simulator-keyboard';
import { ReconnectingStrip } from './simulator-notice-bar';
import { SimulatorPictureFillContext } from './simulator-picture-fill';
import { SimulatorStage } from './simulator-stage';
import type { SessionSimulator } from './simulator-types';

const isLive = ({ status }: SessionSimulator): boolean =>
  status.streaming ?? status.phase?.kind === 'live';

interface KeyboardToggle {
  open: boolean;
  onPress: () => void;
}

// Control and the keyboard, side by side across the screen's width; the keyboard's button closes it again.
function Controls({
  simulator,
  keyboard,
}: {
  simulator: SessionSimulator;
  keyboard: KeyboardToggle;
}): ReactElement {
  const person = simulator.status.control === 'person';

  return (
    <View className="flex-row gap-3 px-4">
      <View className="min-w-0 flex-1">
        <Button
          label={person ? 'Return control' : 'Take control'}
          icon="hand"
          fullWidth
          onPress={person ? simulator.onHandBack : simulator.onTakeControl}
        />
      </View>
      <View className="min-w-0 flex-1">
        <Button
          label={keyboard.open ? 'Hide keyboard' : 'Keyboard'}
          icon="keyboard"
          variant="secondary"
          fullWidth
          onPress={keyboard.onPress}
        />
      </View>
    </View>
  );
}

// The keyboard's button opens the system keyboard on the hidden field, and closes it while it shows; its height lifts the buttons.
function useKeyboardToggle(
  input: RefObject<ComponentRef<typeof TextInput> | null>,
): KeyboardToggle & { height: number } {
  const height = useKeyboardHeight();
  const open = height > 0;

  return {
    open,
    height,
    onPress: () => (open ? input.current?.blur() : input.current?.focus()),
  };
}

const floatingGap = 12;

// The buttons fixed at the screen's foot over the picture, above the home indicator and the keyboard.
function Floating({
  simulator,
  lift,
  keyboard,
}: {
  simulator: SessionSimulator;
  lift: number;
  keyboard: KeyboardToggle;
}): ReactElement {
  const { bottom } = useSafeAreaInsets();

  return (
    <View
      className="absolute inset-x-0"
      style={{ bottom: Math.max(bottom, lift) + floatingGap }}
    >
      <Controls simulator={simulator} keyboard={keyboard} />
    </View>
  );
}

/*
 * The Simulator on a phone, in the full-size sheet whose native header names the device and closes it. Below the header
 * the device's picture fills the width from its top, edge to edge, and the control and keyboard buttons stay fixed over
 * its foot (Milad, 2026-12-07): a same-shaped device is taller at that width than the room below the header.
 */
export function SimulatorPhoneView({
  simulator,
}: {
  simulator: SessionSimulator;
}): ReactElement {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const keyboard = useKeyboardToggle(input);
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
    <View className="flex-1 bg-scrim" style={{ paddingTop: headerHeight }}>
      {status.phase?.kind === 'reconnecting' && (
        <ReconnectingStrip
          deviceName={open?.name ?? 'the device'}
          attempts={status.phase.attempts}
          onRetry={simulator.onReconnect}
        />
      )}
      <SimulatorPictureFillContext value="width">
        <SimulatorStage simulator={simulator} compact />
      </SimulatorPictureFillContext>
      {isLive(simulator) && (
        <Floating
          simulator={simulator}
          lift={keyboard.height}
          keyboard={keyboard}
        />
      )}
      <KeyboardInput input={input} onType={simulator.onType} />
    </View>
  );
}
