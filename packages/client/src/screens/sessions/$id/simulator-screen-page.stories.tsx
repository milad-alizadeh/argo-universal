import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { fn } from 'storybook/test';
import type { SessionSimulator } from '#features/sessions';
import { poolLeases } from './session-simulator-fixtures';
import { useSimulatorScreen } from './simulator-screen-page';

function StillScreen(): ReactElement {
  return (
    <View className="flex-1 justify-end bg-card p-5">
      <Text role="title">Find quiet trails near you</Text>
    </View>
  );
}

const simulator = {
  status: poolLeases,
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
  renderScreen: (): ReactElement => <StillScreen />,
} satisfies SessionSimulator;

// The Session page's stand-in: the Simulator icon's press.
function Opener(): ReactElement {
  const open = useSimulatorScreen(simulator);

  return <Button label="Show Simulator" onPress={open} />;
}

const meta = {
  title: 'Screens/Sessions/Session/SimulatorScreenPage',
  parameters: { screenPreview: true },
  decorators: [withStack()],
  render: (): ReactElement => <Opener />,
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

// A phone's pushed Simulator on a pool device: its title names the checked device and opens the devices to switch to.
export const PoolDevices: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show Simulator' }),
    );
  },
};
