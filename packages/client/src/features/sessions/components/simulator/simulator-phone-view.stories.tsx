import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { fn } from 'storybook/test';
import { SimulatorPhoneView } from './simulator-phone-view';
import type { SessionSimulator } from './simulator-types';
import {
  AppScreen,
  agentDriving,
  personInControl,
  startingNative,
} from './simulator-view-fixtures';

type Props = React.ComponentProps<typeof SimulatorPhoneView>;

// A phone's whole screen.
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
  title: 'Sessions/SimulatorPhoneView',
  component: SimulatorPhoneView,
  render: Frame,
  args: { simulator, onClose: fn() },
  argTypes: { simulator: { control: false } },
} satisfies Meta<typeof SimulatorPhoneView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AgentInControl: Story = {};

export const PersonInControl: Story = {
  args: { simulator: { ...simulator, status: personInControl } },
};

export const Starting: Story = {
  args: { simulator: { ...simulator, status: startingNative } },
};
