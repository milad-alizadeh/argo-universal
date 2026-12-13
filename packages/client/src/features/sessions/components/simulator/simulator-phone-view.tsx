import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import { Button } from '@repo/kit/primitives/actions/button';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import {
  Menu,
  MenuTrigger,
  type MenuAction,
} from '@repo/kit/primitives/overlays/menu';
import {
  useRef,
  useState,
  type ComponentRef,
  type ReactElement,
  type RefObject,
} from 'react';
import { TextInput, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardInput, useKeyboardHeight } from './simulator-keyboard';
import { ReconnectingStrip } from './simulator-notice-bar';
import { SimulatorStage } from './simulator-stage';
import type { SessionSimulator } from './simulator-types';
import { useOpenDevice } from './use-open-device';

const isLive = ({ status }: SessionSimulator): boolean =>
  status.streaming ?? status.phase?.kind === 'live';

// The person drives the live device: the sheet hides its header and every button but the one menu.
export const isPersonDriving = (simulator: SessionSimulator): boolean =>
  isLive(simulator) && simulator.status.control === 'person';

interface KeyboardToggle {
  // The system keyboard's height while it shows, 0 while it is closed.
  height: number;
  onPress: () => void;
}

// The keyboard circle's size until the Button beside it has been measured.
const keyboardDiameter = 52;

/*
 * The Button's height differs by platform (SwiftUI's large control, Compose's, the web's), so the keyboard's circle
 * takes the height the Button was drawn at, and the two always match.
 */
function useButtonHeight(): [number, (event: LayoutChangeEvent) => void] {
  const [height, setHeight] = useState(keyboardDiameter);

  return [
    height,
    ({ nativeEvent }) => setHeight(Math.round(nativeEvent.layout.height)),
  ];
}

// Take control fills the row beside the keyboard's circle, which closes the keyboard again.
function Controls({
  simulator,
  keyboard,
}: {
  simulator: SessionSimulator;
  keyboard: KeyboardToggle;
}): ReactElement {
  const [height, onButtonLayout] = useButtonHeight();

  return (
    <View className="flex-row items-center gap-3 px-4">
      <View className="min-w-0 flex-1" onLayout={onButtonLayout}>
        <Button
          label="Take control"
          icon="hand"
          fullWidth
          onPress={simulator.onTakeControl}
        />
      </View>
      <IconButton
        accessibilityLabel="Keyboard"
        icon="keyboard"
        size="sm"
        insetCircle={{
          diameter: height,
          hitSize: height,
          material: 'dark-glass',
        }}
        onPress={keyboard.onPress}
      />
    </View>
  );
}

// The keyboard's button opens the system keyboard on the hidden field, and closes it while it shows; its height lifts the buttons.
function useKeyboardToggle(
  input: RefObject<ComponentRef<typeof TextInput> | null>,
): KeyboardToggle {
  const height = useKeyboardHeight();

  return {
    height,
    onPress: () =>
      height > 0 ? input.current?.blur() : input.current?.focus(),
  };
}

const floatingGap = 12;

// The buttons fixed at the screen's foot over the picture, above the home indicator and the keyboard.
function Floating({
  simulator,
  keyboard,
}: {
  simulator: SessionSimulator;
  keyboard: KeyboardToggle;
}): ReactElement {
  const { bottom } = useSafeAreaInsets();

  return (
    <View
      className="absolute inset-x-0"
      style={{ bottom: Math.max(bottom, keyboard.height) + floatingGap }}
    >
      <Controls simulator={simulator} keyboard={keyboard} />
    </View>
  );
}

function drivingActions(
  simulator: SessionSimulator,
  keyboard: KeyboardToggle,
  onClose: () => void,
): MenuAction[] {
  return [
    { label: 'Home', icon: 'home', onPress: simulator.onHome },
    {
      label: keyboard.height > 0 ? 'Hide keyboard' : 'Keyboard',
      icon: 'keyboard',
      onPress: keyboard.onPress,
    },
    {
      label: 'Hand back to Agent',
      icon: 'hand',
      section: {},
      onPress: simulator.onHandBack,
    },
    { label: 'Close', icon: 'close', onPress: onClose },
  ];
}

const menuSize = 36;

// The least room between the menu and the screen's top, where the status bar has no inset.
const menuInset = 4;

/*
 * While the person drives, one small menu over the device's status bar, at its right where the battery shows, holds
 * Home, the keyboard, handing back and Close: the phone's own home gesture leaves Argo, so Home is the way out of the app.
 */
function DrivingMenu({
  simulator,
  keyboard,
  onClose,
}: {
  simulator: SessionSimulator;
  keyboard: KeyboardToggle;
  onClose: () => void;
}): ReactElement {
  const { top } = useSafeAreaInsets();

  return (
    <View
      className="absolute right-4 items-center justify-center rounded-full bg-scrim/60"
      style={{
        top: Math.max(menuInset, (top - menuSize) / 2),
        width: menuSize,
        height: menuSize,
      }}
    >
      <Menu
        accessibilityLabel="Simulator actions"
        align="end"
        trigger={<MenuTrigger label="Simulator actions" icon="more" iconOnly />}
        actions={drivingActions(simulator, keyboard, onClose)}
      />
    </View>
  );
}

/*
 * The Simulator on a phone, in a full-size sheet. The device's picture takes the whole screen at its own ratio, so a
 * device shaped as the phone fills it and any other leaves bars. While the Agent drives, the sheet's native header
 * floats over the picture's top and Take control and the keyboard over its foot; once the person drives, the page goes
 * immersive and only the driving menu stays (owner, 2026-12-13).
 */
export function SimulatorPhoneView({
  simulator,
  onClose,
}: {
  simulator: SessionSimulator;
  onClose: () => void;
}): ReactElement {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const keyboard = useKeyboardToggle(input);
  const headerHeight = useFloatingHeaderHeight();
  const { status } = simulator;
  const open = useOpenDevice(simulator);
  const driving = isPersonDriving(simulator);

  return (
    <View className="flex-1 bg-scrim">
      <SimulatorStage simulator={simulator} compact />
      {status.phase?.kind === 'reconnecting' && (
        <View className="absolute inset-x-0" style={{ top: headerHeight }}>
          <ReconnectingStrip
            deviceName={open?.name ?? 'the device'}
            attempts={status.phase.attempts}
            onRetry={simulator.onReconnect}
          />
        </View>
      )}
      {isLive(simulator) &&
        (driving ? (
          <DrivingMenu
            simulator={simulator}
            keyboard={keyboard}
            onClose={onClose}
          />
        ) : (
          <Floating simulator={simulator} keyboard={keyboard} />
        ))}
      <KeyboardInput input={input} onType={simulator.onType} />
    </View>
  );
}
