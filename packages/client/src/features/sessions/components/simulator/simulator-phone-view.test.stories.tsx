import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { expect, fn, waitFor } from 'storybook/test';
import { SimulatorPhoneView } from './simulator-phone-view';
import type { SessionSimulator } from './simulator-types';
import {
  AppScreen,
  agentDriving,
  personInControl,
  startingNative,
} from './simulator-view-fixtures';

type Props = React.ComponentProps<typeof SimulatorPhoneView>;

function Frame(props: Props): ReactElement {
  return (
    <View className="relative h-203 w-97.5 overflow-hidden bg-card">
      <SimulatorPhoneView {...props} />
    </View>
  );
}

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onSelect: fn(),
  onPlay: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onType: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  renderScreen: (): ReactElement => <AppScreen />,
} satisfies SessionSimulator;

const meta = {
  title: 'Tests/Sessions/SimulatorPhoneView',
  component: SimulatorPhoneView,
  render: Frame,
  args: { simulator },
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

export const ReturnsControlToTheAgent: Story = {
  args: { simulator: { ...simulator, status: personInControl } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Return control' }),
    );
    await expect(args.simulator.onHandBack).toHaveBeenCalledTimes(1);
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

export const OpensTheDeviceTheServerPicksWhenNoneIsOpen: Story = {
  args: {
    simulator: {
      ...simulator,
      status: { ...agentDriving, phase: null, selected: null },
    },
  },
  play: async ({ args }) => {
    await waitFor(() => expect(args.simulator.onOpen).toHaveBeenCalledTimes(1));
  },
};

const keyboardButton = { name: 'Keyboard' };

// Control fills the row, with the keyboard's circle beside it at the end.
export const SetsTheControlsSideBySide: Story = {
  play: async ({ canvas }) => {
    const control = canvas
      .getByRole('button', takeControl)
      .getBoundingClientRect();

    const keyboard = canvas
      .getByRole('button', keyboardButton)
      .getBoundingClientRect();

    await expect(control.right).toBeLessThanOrEqual(keyboard.left);
    await expect(control.width).toBeGreaterThan(keyboard.width);
    await expect(control.top).toBeLessThan(keyboard.bottom);
    await expect(keyboard.top).toBeLessThan(control.bottom);
  },
};
