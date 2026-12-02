import { settleLayout } from '@repo/kit/mocks/story-layout';
import { Text } from '@repo/kit/primitives/content/text';
import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { fn } from 'storybook/test';
import type { SessionSimulator } from '#features/sessions';
import { workbenchRuns } from '../../../../mocks/run-configurations';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { idleSession } from './session-detail-view.mocks';
import { agentDriving } from './session-simulator-fixtures';

const showSimulator = 'Show Simulator';

function StillScreen(): ReactElement {
  return (
    <View className="flex-1 justify-end bg-card p-5">
      <Text role="title">Find quiet trails near you</Text>
    </View>
  );
}

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onSelect: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  renderScreen: (): ReactElement => <StillScreen />,
} satisfies SessionSimulator;

const runs = {
  runs: workbenchRuns,
  onStart: fn(),
  onStop: fn(),
  onRestart: fn(),
  renderTerminal: (): null => null,
};

const meta = {
  title: 'Screens/Sessions/Session/HeaderSimulator',
  // A Session page whose props are Session controls, which docgen cannot read.
  tags: ['!autodocs'],
  parameters: { screenPreview: true },
  decorators: [withStack()],
  beforeEach: (): Promise<void> => settleLayout(2560),
  render: (): ReactElement => (
    <FramedSessionPreview
      state="open"
      {...idleSession}
      runs={runs}
      simulator={simulator}
    />
  ),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

// The Simulator icon beside Terminal, not lit.
export const Off: Story = {};

// Lit, with the device in the Inspector.
export const On: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: showSimulator }),
    );
  },
};

export const PhoneOff: Story = {
  beforeEach: (): Promise<void> => settleLayout('phone'),
};

export const PhoneOn: Story = {
  beforeEach: (): Promise<void> => settleLayout('phone'),
  play: On.play,
};
