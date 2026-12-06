import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { expect, fn } from 'storybook/test';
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
  args: { simulator, onClose: fn(), onMinimize: fn() },
} satisfies Meta<typeof SimulatorPhoneView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const TakesControlFromTheAgent: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText('The Agent is in control')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Take control' }));
    await expect(args.simulator.onTakeControl).toHaveBeenCalledTimes(1);
  },
};

export const ReturnsControlToTheAgent: Story = {
  args: { simulator: { ...simulator, status: personInControl } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText('You’re in control')).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Return control' }),
    );
    await expect(args.simulator.onHandBack).toHaveBeenCalledTimes(1);
  },
};

export const ClosesHandingBackAndMinimizesKeepingControl: Story = {
  args: { simulator: { ...simulator, status: personInControl } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Minimize' }));
    await expect(args.onMinimize).toHaveBeenCalledTimes(1);
    await expect(args.simulator.onHandBack).not.toHaveBeenCalled();

    await userEvent.click(canvas.getByRole('button', { name: 'Close' }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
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
    await expect(
      canvas.queryByRole('button', { name: 'Take control' }),
    ).toBeNull();
    await expect(canvas.queryByText('The Agent is in control')).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Close' })).toBeVisible();
  },
};
