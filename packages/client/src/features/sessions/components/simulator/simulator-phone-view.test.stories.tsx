import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { SimulatorPhoneView } from './simulator-phone-view';
import type { SessionSimulator } from './simulator-types';
import {
  AppScreen,
  agentDriving,
  notStarted,
  personInControl,
  poolLeases,
  startingNative,
} from './simulator-view-fixtures';

type Props = React.ComponentProps<typeof SimulatorPhoneView>;

function Frame(props: Props): ReactElement {
  return (
    <View
      testID="phone"
      className="relative h-203 w-97.5 overflow-hidden bg-card"
    >
      <SimulatorPhoneView {...props} />
    </View>
  );
}

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onStart: fn(),
  onSelect: fn(),
  onPlay: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onType: fn(),
  onHome: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  renderScreen: (): ReactElement => <AppScreen />,
} satisfies SessionSimulator;

const meta = {
  title: 'Tests/Sessions/SimulatorPhoneView',
  component: SimulatorPhoneView,
  render: Frame,
  args: { simulator, onClose: fn() },
} satisfies Meta<typeof SimulatorPhoneView>;

export default meta;

const takeControl = { name: 'Take control' };

type Story = StoryObj<typeof meta>;

export const TakesControlFromTheAgent: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('button', takeControl)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', takeControl));
    await expect(args.simulator.onTakeControl).toHaveBeenCalledTimes(1);
  },
};

const driving = { ...simulator, status: personInControl };

const drivingMenu = { name: 'Simulator actions' };

// While the person drives, every control but the one menu goes, so the picture is the whole screen.
export const HidesEveryControlButTheMenuWhileThePersonDrives: Story = {
  args: { simulator: driving },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', drivingMenu)).toBeVisible();
    await expect(canvas.queryByRole('button', takeControl)).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Keyboard' })).toBeNull();
  },
};

const pickFromMenu = async (
  canvas: { getByRole: typeof screen.getByRole },
  userEvent: { click: (element: Element) => Promise<void> },
  name: string,
): Promise<void> => {
  await userEvent.click(canvas.getByRole('button', drivingMenu));
  const row = await screen.findByRole('menuitem', { name });

  await settleOverlays(row);
  await userEvent.click(row);
};

// The phone's own home gesture leaves Argo, so the menu's Home presses the device's.
export const PressesTheDevicesHomeFromTheMenu: Story = {
  args: { simulator: driving },
  play: async ({ args, canvas, userEvent }) => {
    await pickFromMenu(canvas, userEvent, 'Home');
    await expect(args.simulator.onHome).toHaveBeenCalledTimes(1);
  },
};

export const HandsBackFromTheMenu: Story = {
  args: { simulator: driving },
  play: async ({ args, canvas, userEvent }) => {
    await pickFromMenu(canvas, userEvent, 'Hand back to Agent');
    await expect(args.simulator.onHandBack).toHaveBeenCalledTimes(1);
  },
};

// The hidden header's Close moves into the menu.
export const ClosesFromTheMenu: Story = {
  args: { simulator: driving },
  play: async ({ args, canvas, userEvent }) => {
    await pickFromMenu(canvas, userEvent, 'Close');
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

// A device shaped as the phone fills its whole screen: no header room is kept above it.
export const FillsTheWholeScreen: Story = {
  play: async ({ canvas }) => {
    const frame = canvas
      .getByLabelText('Checkout QA screen')
      .getBoundingClientRect();

    const view = canvas.getByTestId('phone').getBoundingClientRect();

    await expect(frame.top).toBe(view.top);
    await expect(frame.height).toBe(view.height);
  },
};

export const TypesIntoTheDeviceFromTheKeyboardField: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Keyboard' }));
    await userEvent.keyboard('hi');
    await expect(args.simulator.onType).toHaveBeenCalledWith('h');
    await expect(args.simulator.onType).toHaveBeenCalledWith('i');
  },
};

export const OffersNoControlsWhileTheDeviceStarts: Story = {
  args: { simulator: { ...simulator, status: startingNative } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', takeControl)).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Keyboard' })).toBeNull();
  },
};

export const ReopensTheDeviceThisCheckoutLeasesWhenNoneIsOpen: Story = {
  args: {
    simulator: {
      ...simulator,
      status: {
        ...agentDriving,
        devices: poolLeases.devices,
        phase: null,
        selected: null,
      },
    },
  },
  play: async ({ args }) => {
    await waitFor(() => expect(args.simulator.onOpen).toHaveBeenCalledTimes(1));
  },
};

export const StartsADeviceOnlyWhenAskedOnAPhone: Story = {
  args: { simulator: { ...simulator, status: notStarted } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Start Simulator' }),
    );
    await expect(args.simulator.onStart).toHaveBeenCalledOnce();
    await expect(args.simulator.onOpen).not.toHaveBeenCalled();
  },
};

const keyboardButton = { name: 'Keyboard' };

// Take control fills the row, with the keyboard circle beside it at the end, the same height and level with it.
export const SetsTheControlsSideBySide: Story = {
  play: async ({ canvas }) => {
    // On a cold page the row is still laying out when the story starts, so the buttons are read once they agree.
    await waitFor(async () => {
      const control = canvas
        .getByRole('button', takeControl)
        .getBoundingClientRect();

      const keyboard = canvas
        .getByRole('button', keyboardButton)
        .getBoundingClientRect();

      await expect(control.right).toBeLessThanOrEqual(keyboard.left);
      await expect(keyboard.height).toBe(control.height);
      await expect(keyboard.top).toBe(control.top);
      await expect(control.width).toBeGreaterThan(keyboard.width);
      await expect(control.top).toBeLessThan(keyboard.bottom);
      await expect(keyboard.top).toBeLessThan(control.bottom);
    });
  },
};
